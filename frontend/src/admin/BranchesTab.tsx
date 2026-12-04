import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { englishCopy } from "../translit";
import { ApiError, StructureResult, addBranch, editBranch, getStructure, moveBranch, undoMove } from "../api";
import { day, dayMonthYear } from "./format";
import { Lang } from "../i18n";
import { branchesText } from "./branchesText";
import { Dialog, Foot } from "./UsersTab";
import "./users.css";

type BranchModal = { kind: "branch"; id: number | null; code: string; name: string; sector: string; area: string; tried: boolean; taken?: boolean };
type Modal = BranchModal | { kind: "move"; id: number; to: string; mode: "all" | "from"; date: string; tried: boolean } | null;

const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

export default function BranchesTab({ lang, toast }: { lang: Lang; toast: (m: string) => void }) {
  const t = branchesText(lang);
  const ar = lang === "ar";
  const iso = (s: string | number) => (ar ? "⁦" + s + "⁩" : String(s));
  const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
  const [month, setMonth] = useState<string | undefined>();
  const [raw, setData] = useState<StructureResult | null>(null);
  const data = useMemo(() => (raw && !ar ? englishCopy(raw) : raw), [raw, ar]);
  const storedName = (id: number) => raw?.sectors.flatMap((s) => s.areas.flatMap((a) => a.branches)).find((x) => x.id === id)?.name ?? "";
  const [failed, setFailed] = useState(false);
  const [sec, setSec] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [showUnl, setShowUnl] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    getStructure(month).then(setData).catch(() => setFailed(true));
  }, [month]);
  useEffect(load, [load]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setModal(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  if (failed) return <section className="card us-card" role="alert"><p className="muted">{t.failed}</p><button type="button" className="b-second" style={{ alignSelf: "flex-start" }} onClick={load}>{t.retry}</button></section>;
  if (!data) return <section className="card us-card"><p className="muted">{t.loading}</p></section>;

  const all = data.sectors.flatMap((s) => s.areas.flatMap((a) => a.branches.map((b) => ({ ...b, area: a, sector: s }))));
  const noT = all.filter((b) => b.target === null).length;
  const noS = all.filter((b) => !b.has_sales).length;
  // Areas are known by their manager everywhere (owner, 2026-12-04); the stored area name is the fallback.
  const areaTitle = (a: { name: string; manager: string | null }) => t.areaOf(a.manager ?? a.name);
  const areaLabel = (id: number) => {
    const s = data.sectors.find((x) => x.areas.some((a) => a.id === id))!;
    return s.name + " · " + areaTitle(s.areas.find((a) => a.id === id)!);
  };
  const monthName = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString(ar ? "ar-EG" : "en-GB", { month: "long", numberingSystem: "latn" } as Intl.DateTimeFormatOptions);
  const tiles: [number, string][] = [[all.length, "#16161A"], [data.unlisted.length, data.unlisted.length ? "#B42318" : "#2F7D43"], [noT, noT ? "#B42318" : "#2F7D43"], [noS, "#8A5300"]];
  const tileHint = t.brTiles.map(([, h]) => (typeof h === "function" ? h(data.sectors.length) : h));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) {
      if (e instanceof ApiError && e.status === 409 && modal?.kind === "branch") setModal({ ...modal, tried: true, taken: true });
      else toast(t.saveFailed);
    } finally { setBusy(false); }
  };

  // ---------- add / edit dialog
  let branchForm = null;
  if (modal?.kind === "branch") {
    const m = modal;
    const editing = m.id !== null;
    const codeBad = !/^\d+$/.test(m.code.trim()) || !!m.taken || all.some((b) => b.code === m.code.trim() && b.id !== m.id);
    const nameBad = !m.name.trim();
    const sector = data.sectors.find((s) => String(s.id) === m.sector);
    const set = (o: Partial<BranchModal>) => setModal({ ...m, ...o });
    const save = (e: FormEvent) => {
      e.preventDefault();
      if (codeBad || nameBad || !m.area) { set({ tried: true }); return; }
      const body = { code: m.code.trim(), name: m.name.trim() };
      void run(async () => {
        if (editing) { await editBranch(m.id!, body); toast(t.branchSaved(body.name)); }
        else { await addBranch({ ...body, area_id: Number(m.area) }); toast(t.branchAdded(body.name)); }
        setModal(null); load();
      });
    };
    branchForm = (
      <Dialog title={editing ? t.editBranchT(m.name) : t.newBranchT} width={600} onClose={() => setModal(null)} onSubmit={save} closeL={t.close}>
        <div className="us-grid">
          <label className="us-f">{t.fBCode}<input className={m.tried && codeBad ? "bad" : ""} value={m.code} inputMode="numeric" onChange={(e) => set({ code: latin(e.target.value), taken: false })} />
            {m.tried && codeBad && <span className="us-err">{t.eBCode}</span>}</label>
          <label className="us-f">{t.fBName}<input className={m.tried && nameBad ? "bad" : ""} value={m.name} onChange={(e) => set({ name: e.target.value, taken: false })} />
            {m.tried && nameBad && <span className="us-err">{t.eBName}</span>}</label>
          <label className="us-f">{t.fSector}<select value={m.sector} disabled={editing} onChange={(e) => {
            const s = data.sectors.find((x) => String(x.id) === e.target.value);
            set({ sector: e.target.value, area: s?.areas[0] ? String(s.areas[0].id) : "" });
          }}>{data.sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="us-f">{t.fArea}<select value={m.area} disabled={editing} onChange={(e) => set({ area: e.target.value })}>
            {(sector?.areas ?? []).map((a) => <option key={a.id} value={a.id}>{areaTitle(a)}</option>)}</select></label>
        </div>
        {editing && <span className="us-hint">{t.useMove}</span>}
        <Foot cancel={t.cancel} onCancel={() => setModal(null)} busy={busy}>{editing ? t.save : t.addW}</Foot>
      </Dialog>
    );
  }

  // ---------- move dialog: all history, or only the days from a date
  let moveForm = null;
  if (modal?.kind === "move") {
    const m = modal;
    const b = all.find((x) => x.id === m.id)!;
    const from = areaLabel(b.area.id);
    const opts = data.sectors.flatMap((s) => s.areas.filter((a) => a.id !== b.area.id).map((a) => ({ v: String(a.id), label: s.name + " · " + areaTitle(a) })));
    const to = opts.find((o) => o.v === m.to)?.label ?? "";
    const fromMode = m.mode === "from";
    const dateTxt = m.date ? dayMonthYear(lang, day(m.date)) : "…";
    const dateBad = fromMode && (!m.date || (!!b.move?.start && m.date <= b.move.start));
    const save = (e: FormEvent) => {
      e.preventDefault();
      if (dateBad) { setModal({ ...m, tried: true }); return; }
      void run(async () => {
        await moveBranch(b.id, Number(m.to), fromMode ? m.date : null);
        toast(t.moved(b.name, to)); setModal(null); load();
      });
    };
    moveForm = (
      <Dialog title={t.moveT(b.name)} width={560} onClose={() => setModal(null)} onSubmit={save} closeL={t.close}>
        <div className="br-from"><span>{t.moveFrom}</span><b>{from}</b>
          {b.move && <button type="button" className="b-small" style={{ marginInlineStart: "auto" }} disabled={busy} onClick={() => void run(async () => {
            await undoMove(b.id); toast(t.unmoved(b.name)); setModal(null); load();
          })}>{t.undoMove}</button>}</div>
        <label className="us-f">{t.moveTo}<select value={m.to} onChange={(e) => setModal({ ...m, to: e.target.value })}>
          {opts.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</select></label>
        <fieldset className="br-modes">
          <legend>{t.moveHist}</legend>
          {([["all", t.moveAll, t.moveAllD], ["from", t.moveFromL, t.moveFromD]] as const).map(([v, label, d]) => (
            <label key={v} className={"br-mode" + (m.mode === v ? " on" : "")}>
              <input type="radio" name="movemode" checked={m.mode === v} onChange={() => setModal({ ...m, mode: v })} />
              <span><b>{label}</b><span>{d}</span></span>
            </label>
          ))}
        </fieldset>
        {fromMode && (
          <label className="us-f">{t.moveDate}
            <input type="date" className={m.tried && dateBad ? "bad" : undefined} value={m.date} min={b.move?.start ?? undefined}
              onChange={(e) => setModal({ ...m, date: e.target.value })} />
            {m.tried && dateBad && <span className="us-err">{t.eDate}</span>}
          </label>
        )}
        <div role="status" className="br-prev">{fromMode ? t.movePrevFrom(b.name, dateTxt, from, to) : t.movePrevAll(b.name, from, to)}</div>
        <Foot cancel={t.cancel} onCancel={() => setModal(null)} busy={busy || !m.to}>{t.moveBtn}</Foot>
      </Dialog>
    );
  }

  const newBranch = (name = "") => {
    const s = data.sectors.find((x) => x.areas.length) ?? data.sectors[0];
    setModal({ kind: "branch", id: null, code: "", name, sector: s ? String(s.id) : "", area: s?.areas[0] ? String(s.areas[0].id) : "", tried: false });
  };

  return (
    <>
      <div className="br-bar" role="tabpanel">
        <div role="group" aria-label={t.monthL}>
          {data.months.map((m) => (
            <button key={m} type="button" className={"seg-btn" + (m === data.month ? " on" : "")} aria-pressed={m === data.month} onClick={() => setMonth(m)}>{monthName(m)}</button>
          ))}
        </div>
        <button type="button" className="b-primary" onClick={() => newBranch()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{t.addBranch}
        </button>
      </div>
      <div className="us-tiles">
        {tiles.map(([n, c], i) => (
          <div key={i} className="br-tile"><span className="us-tile-n" style={{ color: c }}>{iso(n)}</span><span className="us-tile-l">{t.brTiles[i][0]}</span><span className="us-tile-h">{tileHint[i]}</span></div>
        ))}
      </div>
      {data.unlisted.length > 0 && (
        <section className="br-alert" aria-label={t.unlistedL}>
          <div className="br-alert-h">
            <b className="br-alert-n">{iso(data.unlisted.length)}</b>
            <span className="br-alert-t">{t.unlistedBar(data.unlisted.map((u) => u.name))}</span>
            <button type="button" className="b-small" aria-expanded={showUnl} onClick={() => setShowUnl(!showUnl)}>{showUnl ? t.hideNames : t.reviewNames}</button>
          </div>
          {showUnl && (
            <>
              <span className="br-unl-d">{t.unlistedD}</span>
              <div className="br-unl-list">
                {data.unlisted.map((u, i) => (
                  <div key={raw!.unlisted[i].name} className="br-unl-i">
                    <b>{u.name}</b>
                    <span>{u.rows === null || u.net === null ? t.unlNoSize(u.last_file) : t.unlSize(iso(fmt(u.rows)), iso(fmt(u.net)))}</span>
                    {u.hint && <span className="br-unl-h">{u.hint.kind === "second" ? t.hintSecond(u.hint.branch) : t.hintTypo(u.hint.branch)}</span>}
                    {/* The stored (Arabic) name goes in the form, so the new branch matches the sales files in English mode too. */}
                    <button type="button" className="b-small" onClick={() => newBranch(raw!.unlisted[i].name)}>{t.addAsBranch}</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}
      <div className="br-filter">
        <input type="search" className="br-search" placeholder={t.searchPh} aria-label={t.searchPh} value={q} onChange={(e) => setQ(e.target.value)} />
        <div role="group" aria-label={t.fSector}>
          <button type="button" className={"seg-btn" + (sec === null ? " on" : "")} aria-pressed={sec === null} onClick={() => setSec(null)}>{t.allSectors}</button>
          {data.sectors.map((s) => (
            <button key={s.id} type="button" className={"seg-btn" + (sec === s.id ? " on" : "")} aria-pressed={sec === s.id} onClick={() => setSec(s.id)}>{s.name}</button>
          ))}
        </div>
      </div>
      {(() => {
        const needle = latin(q.trim()).toLowerCase();
        // Search matches the shown name, the stored (Arabic) name, the code and the branch manager.
        const hit = (b: (typeof all)[number]) => !needle || b.name.toLowerCase().includes(needle) || storedName(b.id).includes(needle) || (b.code ?? "").includes(needle) || !!b.manager?.toLowerCase().includes(needle);
        const cards = data.sectors.filter((s) => sec === null || s.id === sec).flatMap((s) => s.areas.map((a) => ({ s, a, list: a.branches.filter((b) => hit({ ...b, area: a, sector: s })) })))
          .filter((c) => !needle || c.list.length);
        if (!cards.length) return <p className="muted br-empty">{needle ? t.noMatch : t.noAreas}</p>;
        return (
          <div className="br-grid">
            {cards.map(({ s, a, list }) => {
              const bad = a.branches.filter((b) => b.target === null || !b.has_sales).length;
              return (
                <section key={a.id} className="br-card">
                  <div className="br-card-h">
                    <span className="br-card-t"><b>{areaTitle(a)}</b><span>{s.name} · {t.branchCount(a.branches.length)}</span></span>
                    {a.branches.length > 0 && <span className={"br-flag " + (bad ? "p-bad" : "p-good")}>{bad ? t.reviewN(bad) : t.allGood}</span>}
                  </div>
                  {!list.length && <p className="br-none">{t.noBranches}</p>}
                  {list.map((b) => {
                    const st = b.target === null ? "bad" : !b.has_sales ? "warn" : "ok";
                    return (
                      <div key={b.id} className="br-b">
                        <span className={"br-dot " + st} title={st === "bad" ? t.flagNoT : st === "warn" ? t.flagNoS : t.statusOk} aria-hidden="true" />
                        <span className="br-b-t">
                          <span><b>{b.name}</b> <small>· {iso(b.code ?? "—")}</small></span>
                          <span className={b.manager ? undefined : "br-nomgr"}>{b.manager ? t.managerOf(b.manager) : t.noManager}</span>
                          <span>{b.target !== null ? t.targetOf(iso(fmt(b.target))) : t.flagNoT}{!b.has_sales ? " · " + t.flagNoS : ""}</span>
                          {b.move && <span className="br-moved">{b.move.start ? t.movedFrom(dayMonthYear(lang, day(b.move.start))) : t.movedAll}</span>}
                        </span>
                        <button type="button" className="b-small" onClick={() => setModal({ kind: "branch", id: b.id, code: b.code ?? "", name: storedName(b.id), sector: String(s.id), area: String(a.id), tried: false })}>{t.editW}</button>
                        <button type="button" className="b-small" onClick={() => {
                          const first = data.sectors.flatMap((x) => x.areas).find((x) => x.id !== a.id);
                          setModal({ kind: "move", id: b.id, to: first ? String(first.id) : "", mode: "all", date: "", tried: false });
                        }}>{t.moveW}</button>
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </div>
        );
      })()}
      {branchForm}{moveForm}
    </>
  );
}
