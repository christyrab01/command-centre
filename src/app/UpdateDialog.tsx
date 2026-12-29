import { installUpdate, useUpdates } from "../core/updates";
import { Dialog, Meter } from "../ui";

/** What's new, straight from the version list: one line per change. */
const lines = (notes: string) => notes.split("\n").map((l) => l.replace(/^\s*[-*]\s+/, "").trim()).filter(Boolean);

export function UpdateDialog() {
  const { found, open, progress, failed } = useUpdates();
  if (!found || !open) return null;
  const busy = progress !== null;
  const close = () => { if (!busy) useUpdates.setState({ open: false, failed: null }); };
  const news = lines(found.notes);
  return (
    <Dialog
      title={`Version ${found.version} is ready`} close={close}
      footer={<>
        <button className="btn plain" disabled={busy} onClick={close}>Later</button>
        <button className="btn main" data-first disabled={busy} onClick={installUpdate}>{failed ? "Try again" : "Update and restart"}</button>
      </>}
    >
      <div className="update">
        {news.length > 0 && <ul>{news.map((l) => <li key={l}>{l}</li>)}</ul>}
        {busy
          ? <div role="status"><p>{progress < 1 ? "Downloading" : "Installing. Command Centre will close and open again."}</p><Meter value={progress * 100} /></div>
          : failed ? <p role="alert" className="failed">{failed}</p>
          : <p className="soft">You have version {__APP_VERSION__}. Your boards, tasks and settings stay as they are.</p>}
      </div>
    </Dialog>
  );
}
