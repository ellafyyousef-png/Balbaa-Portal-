import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { englishCopy } from "../translit";
import { Account, AccountsResult, ApiError, Me, addAccount, deleteAccount, editAccount, listAccounts, setAccountPassword, startViewAs, viewAsToken } from "../api";
import { Lang, T } from "../i18n";
import { usersText } from "./usersText";
import "./users.css";
import PwRequests from "./PwRequests";

// Role order from the design.
const ROLES = ["admin", "owner", "top_management", "cosmetics_manager", "sector_manager", "supervisor", "area_manager", "branch_manager"];
const GLOBAL = ["admin", "owner", "top_management", "cosmetics_manager"];
const ISSUES = ["scope_missing", "scope_unknown", "no_password"] as const;

type UserModal = { kind: "user"; editing: boolean; code: string; name: string; role: string; scope: string; pw: string; pw2: string; active: boolean; tried: boolean; codeTaken?: boolean };
type Modal = UserModal | { kind: "pw"; code: string; pw: string; pw2: string; show: boolean; tried: boolean } | { kind: "del"; code: string } | null;

const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

export default function UsersTab({ lang, user, toast, onRequests }: { lang: Lang; user: Me; toast: (m: string) => void; onRequests?: (n: number) => void }) {
  const t = usersText(lang);
  const roles = T[lang].roles;
  const ar = lang === "ar";
  const num = (n: number) => (ar ? "⁦" + n + "⁩" : String(n));
  const [raw, setData] = useState<AccountsResult | null>(null);
  // English mode shows names in English letters; edits always send the stored (Arabic) name.
  const data = useMemo(() => (raw && !ar ? englishCopy(raw) : raw), [raw, ar]);
  const storedName = (code: string) => raw?.users.find((x) => x.code === code)?.name ?? "";
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("all");
  const [issueF, setIssueF] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    listAccounts().then(setData).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setModal(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  if (failed) return <section className="card us-card" role="alert"><p className="muted">{t.failed}</p><button type="button" className="b-second" style={{ alignSelf: "flex-start" }} onClick={load}>{t.retry}</button></section>;
  if (!data) return <section className="card us-card"><p className="muted">{t.loading}</p></section>;

  const minPw = data.min_password;
  const pwOk = (a: string, b: string) => a.length >= minPw && a === b;
  const replace = (u: Account) => setData((d) => d && { ...d, users: d.users.map((x) => (x.code === u.code ? u : x)) });
  const scopeText = (u: Account) =>
    u.scope ? (u.scope.level === "area" ? t.areaOf(u.scope.name) : u.scope.name) : GLOBAL.includes(u.role) ? t.allBranches : t.noScope;

  const needle = latin(q.trim()).toLowerCase();
  const rows = data.users.filter((u) => (roleF === "all" || u.role === roleF) && (!issueF || u.issue === issueF)
    && (!needle || u.code.includes(needle) || u.name.toLowerCase().includes(needle)));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) {
      if (e instanceof ApiError && e.status === 409 && modal?.kind === "user") setModal({ ...modal, tried: true, codeTaken: true });
      else if (e instanceof ApiError && e.status === 409 && modal?.kind === "del") { toast(t.hasDecisions); setModal(null); }
      else toast(t.saveFailed);
    } finally { setBusy(false); }
  };

  const toggle = (u: Account) => run(async () => {
    const on = !u.active;
    replace(await editAccount(u.code, { name: storedName(u.code), role: u.role, scope_id: u.scope?.id ?? null, active: on }));
    toast(t.toggled(u.name, on));
  });

  // ---------- user modal
  let userForm = null;
  if (modal?.kind === "user") {
    const m = modal;
    const level = data.scope_level[m.role];
    const codeDup = !m.editing && (m.codeTaken || data.users.some((u) => u.code === m.code.trim()));
    const codeBad = !/^\d+$/.test(m.code.trim()) || codeDup;
    const nameBad = !m.name.trim();
    const scopeBad = !!level && !m.scope;
    const pwBad = !m.editing ? !pwOk(m.pw, m.pw2) : (m.pw || m.pw2 ? !pwOk(m.pw, m.pw2) : false);
    const opts = level ? data.scopes[level] : [];
    const set = (o: Partial<UserModal>) => setModal({ ...m, ...o });
    const save = (e: FormEvent) => {
      e.preventDefault();
      if (codeBad || nameBad || scopeBad || pwBad) { set({ tried: true }); return; }
      const body = { name: m.name.trim(), role: m.role, scope_id: level ? Number(m.scope) : null, active: m.active, ...(m.pw ? { password: m.pw } : {}) };
      void run(async () => {
        if (m.editing) { replace(await editAccount(m.code, body)); toast(t.userSaved(body.name)); }
        else { const u = await addAccount(m.code.trim(), body); setData((d) => d && { ...d, users: [...d.users, u] }); toast(t.userAdded(body.name)); }
        setModal(null);
      });
    };
    const bad = (on: boolean) => (m.tried && on ? " bad" : "");
    userForm = (
      <Dialog title={m.editing ? t.editUserT(m.name) : t.newUserT} width={600} onClose={() => setModal(null)} onSubmit={save} closeL={t.close}>
        <div className="us-grid">
          <label className="us-f">{t.fCode}<input className={bad(codeBad)} value={m.code} inputMode="numeric" disabled={m.editing} onChange={(e) => set({ code: latin(e.target.value), codeTaken: false })} />
            {m.tried && codeBad && <span className="us-err">{codeDup ? t.eCodeDup : t.eCodeNum}</span>}</label>
          <label className="us-f">{t.fName}<input className={bad(nameBad)} value={m.name} onChange={(e) => set({ name: e.target.value })} />
            {m.tried && nameBad && <span className="us-err">{t.eName}</span>}</label>
          <label className="us-f">{t.fRole}<select value={m.role} disabled={m.code === user.employee_code} onChange={(e) => set({ role: e.target.value, scope: "" })}>
            {ROLES.map((r) => <option key={r} value={r}>{roles[r]}</option>)}</select></label>
          <label className="us-f">{t.fScope}<select className={bad(scopeBad)} value={m.scope} disabled={!level} onChange={(e) => set({ scope: e.target.value })}>
            {level ? <><option value="">{t.choose}</option>{opts.map((s) => <option key={s.id} value={s.id}>{level === "area" ? t.areaOf(s.name) : s.name}</option>)}</> : <option value="">{t.allBranches}</option>}
          </select>{m.tried && scopeBad && <span className="us-err">{t.eScope}</span>}</label>
          <label className="us-f">{t.fPw}<input className={bad(pwBad)} type="password" value={m.pw} autoComplete="new-password" placeholder={m.editing ? t.pwPhEdit : ""} onChange={(e) => set({ pw: e.target.value })} /></label>
          <label className="us-f">{t.fPw2}<input className={bad(pwBad)} type="password" value={m.pw2} autoComplete="new-password" onChange={(e) => set({ pw2: e.target.value })} /></label>
        </div>
        {m.tried && pwBad && <span className="us-err">{t.ePw(minPw)}</span>}
        <span className="us-hint">{m.editing ? t.pwHintEdit : t.pwHintNew(minPw)}</span>
        <label className="us-check"><input type="checkbox" checked={m.active} disabled={m.code === user.employee_code} onChange={(e) => set({ active: e.target.checked })} />{t.fActive}</label>
        <Foot cancel={t.cancel} onCancel={() => setModal(null)} busy={busy}>{m.editing ? t.save : t.addW}</Foot>
      </Dialog>
    );
  }

  let pwForm = null;
  if (modal?.kind === "pw") {
    const m = modal;
    const u = data.users.find((x) => x.code === m.code)!;
    const bad = m.tried && !pwOk(m.pw, m.pw2);
    const set = (o: Partial<typeof m>) => setModal({ ...m, ...o });
    const gen = () => {
      const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
      const r = new Uint32Array(10); crypto.getRandomValues(r);
      const s = Array.from(r, (x) => abc[x % abc.length]).join("");
      set({ pw: s, pw2: s, show: true });
    };
    const save = (e: FormEvent) => {
      e.preventDefault();
      if (!pwOk(m.pw, m.pw2)) { set({ tried: true }); return; }
      void run(async () => { replace(await setAccountPassword(m.code, m.pw)); toast(t.pwSaved(u.name)); setModal(null); });
    };
    pwForm = (
      <Dialog title={t.pwT(u.name)} width={520} onClose={() => setModal(null)} onSubmit={save} closeL={t.close}>
        <span className="us-d">{t.pwD}</span>
        <label className="us-f">{t.fPw}<span className="us-pwrow">
          <input className={bad ? "bad" : ""} type={m.show ? "text" : "password"} value={m.pw} autoComplete="new-password" onChange={(e) => set({ pw: e.target.value })} />
          <button type="button" className="b-second" onClick={() => set({ show: !m.show })}>{m.show ? t.hide : t.show}</button>
          <button type="button" className="b-second" onClick={gen}>{t.generate}</button>
        </span></label>
        <label className="us-f">{t.fPw2}<input className={bad ? "bad" : ""} type={m.show ? "text" : "password"} value={m.pw2} autoComplete="new-password" onChange={(e) => set({ pw2: e.target.value })} /></label>
        {bad && <span className="us-err">{t.ePw(minPw)}</span>}
        <Foot cancel={t.cancel} onCancel={() => setModal(null)} busy={busy}>{t.save}</Foot>
      </Dialog>
    );
  }

  let delForm = null;
  if (modal?.kind === "del") {
    const u = data.users.find((x) => x.code === modal.code)!;
    const save = (e: FormEvent) => {
      e.preventDefault();
      void run(async () => {
        await deleteAccount(u.code);
        setData((d) => d && { ...d, users: d.users.filter((x) => x.code !== u.code) });
        toast(t.userDeleted(u.name)); setModal(null);
      });
    };
    delForm = (
      <Dialog title={t.delT} width={440} onClose={() => setModal(null)} onSubmit={save} closeL={t.close}>
        <span className="us-d">{t.delD(u.name)}</span>
        <Foot cancel={t.cancel} onCancel={() => setModal(null)} busy={busy} danger>{t.delBtn}</Foot>
      </Dialog>
    );
  }

  return (
    <>
      <PwRequests lang={lang} toast={toast} onCount={onRequests} />
      <div className="us-tiles" role="tabpanel">
        {ISSUES.map((k) => {
          const n = data.users.filter((u) => u.issue === k).length;
          const on = issueF === k;
          return (
            <button key={k} type="button" aria-pressed={on} className={"us-tile" + (on ? " on" : "")} onClick={() => setIssueF(on ? null : k)}>
              <span className="us-tile-n" style={{ color: n ? "#B42318" : "#2F7D43" }}>{num(n)}</span>
              <span className="us-tile-l">{t.issues[k][0]}</span>
              <span className="us-tile-h">{t.issues[k][1]}</span>
            </button>
          );
        })}
      </div>
      <section className="card us-card">
        <div className="us-head">
          <div className="us-head-t"><span className="eyebrow">{t.usersL}</span><span className="card-t">{t.usersTitle(rows.length, data.users.length)}</span><span className="muted us-note">{t.pwNote}</span></div>
          <div className="us-tools">
            <label className="us-lab">{t.searchL}<input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.userPh} /></label>
            <label className="us-lab">{t.colRole}<select value={roleF} onChange={(e) => setRoleF(e.target.value)}>
              <option value="all">{t.roleAll}</option>{ROLES.map((r) => <option key={r} value={r}>{roles[r]}</option>)}</select></label>
            <button type="button" className="b-primary" onClick={() => setModal({ kind: "user", editing: false, code: "", name: "", role: "branch_manager", scope: "", pw: "", pw2: "", active: true, tried: false })}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{t.addUser}
            </button>
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="htable us-table">
            <thead><tr><th>{t.colUser}</th><th>{t.colRole}</th><th>{t.colScope}</th><th>{t.colStatus}</th><th>{t.active}</th><th><span className="sr">{t.colAction}</span></th></tr></thead>
            <tbody>
              {rows.map((u) => {
                const self = u.code === user.employee_code;
                const iss = u.issue ? t.issues[u.issue] : null;
                return (
                  <tr key={u.code} style={u.active ? undefined : { opacity: .6 }}>
                    <td><span className="us-who"><span className="us-av" aria-hidden="true">{u.name.replace(/^(Dr\. |د\. ?)/, "").charAt(0)}</span><span className="us-nm"><b>{u.name}</b><span>{ar ? "⁦" + u.code + "⁩" : u.code}</span></span></span></td>
                    <td>{roles[u.role] ?? u.role}</td>
                    <td>{scopeText(u)}</td>
                    <td><span title={iss ? iss[1] : ""} className={"pill " + (!u.active ? "p-mute" : iss ? "p-bad" : "p-good")}>{!u.active ? t.disabledW : iss ? iss[0] : t.ok}</span></td>
                    <td><label className="us-switch"><input type="checkbox" role="switch" aria-label={t.active + " · " + u.name} checked={u.active} disabled={self || busy} onChange={() => toggle(u)} /><span aria-hidden="true" className="us-track" /><span aria-hidden="true" className="us-knob" /></label></td>
                    <td className="us-acts"><span>
                      <button type="button" className="b-small" onClick={() => setModal({ kind: "user", editing: true, code: u.code, name: storedName(u.code), role: u.role, scope: u.scope && data.scope_level[u.role] === u.scope.level ? String(u.scope.id) : "", pw: "", pw2: "", active: u.active, tried: false })}>{t.editW}</button>
                      <button type="button" className="b-small" onClick={() => setModal({ kind: "pw", code: u.code, pw: "", pw2: "", show: false, tried: false })}>{t.pwW}</button>
                      {u.active && !u.issue && u.role !== "admin" && (
                        <button type="button" className="b-small" onClick={() => run(async () => {
                          const { access_token } = await viewAsToken(u.code);
                          startViewAs(access_token, `${u.name} · ${roles[u.role] ?? u.role}`);
                          window.location.assign("/");
                        })}>{t.viewAs}</button>
                      )}
                      {!self && <button type="button" className="b-small us-del" aria-label={t.delL(u.name)} onClick={() => setModal({ kind: "del", code: u.code })}>{t.delW}</button>}
                    </span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="us-empty">{t.noUsers}</p>}
        </div>
      </section>
      {userForm}{pwForm}{delForm}
    </>
  );
}

export function Dialog({ title, width, onClose, onSubmit, closeL, children }: { title: string; width: number; onClose: () => void; onSubmit: (e: FormEvent) => void; closeL: string; children: React.ReactNode }) {
  return (
    <div className="us-modal">
      <button type="button" aria-label={closeL} className="us-scrim" onClick={onClose} />
      <form role="dialog" aria-modal="true" aria-label={title} onSubmit={onSubmit} noValidate style={{ width: `min(${width}px, 100%)` }}>
        <div className="us-mhead"><span>{title}</span><button type="button" aria-label={closeL} onClick={onClose}>×</button></div>
        {children}
      </form>
    </div>
  );
}

export function Foot({ cancel, onCancel, busy, danger, children }: { cancel: string; onCancel: () => void; busy: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <div className="us-foot">
      <button type="button" className="b-second" onClick={onCancel}>{cancel}</button>
      <button type="submit" className="b-primary" disabled={busy} style={danger ? { background: "#B42318" } : undefined}>{children}</button>
    </div>
  );
}
