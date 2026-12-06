import { useState } from "react";
import { backupFilename, buildBackupZip, readBackupZip, type BackupData } from "../../shared/backup";
import { api } from "../api";
import { ErrorBox, Field, PageTitle, useAction } from "../components/ui";
import { useSession } from "../session";
import { OwnerOnly } from "./Users";

export default function Backup() {
  const { me } = useSession();
  const download = useAction();
  const restore = useAction();
  const [progress, setProgress] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);

  if (me.role !== "owner") return <OwnerOnly />;

  function makeBackup() {
    void download.run(async () => {
      setMissing([]);
      setProgress("Collecting your shop's data…");
      const data = await api<BackupData>("/backup/data");
      const attachments = data.tables.attachments as { id: string; r2_key: string; filename: string }[];
      const files: { key: string; bytes: Uint8Array }[] = [];
      const lost: string[] = [];
      for (const [i, a] of attachments.entries()) {
        setProgress(`Collecting files: ${i + 1} of ${attachments.length}`);
        try {
          const buf = await api<ArrayBuffer>(`/backup/file/${a.id}`);
          files.push({ key: a.r2_key, bytes: new Uint8Array(buf) });
        } catch {
          lost.push(a.filename);
        }
      }
      setProgress("Making the backup file…");
      const zip = buildBackupZip(data, files);
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = backupFilename(new Date());
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMissing(lost);
      setProgress(`Backup downloaded: ${link.download}`);
    });
  }

  function doRestore() {
    if (!file) return;
    void restore.run(async () => {
      setProgress("Reading the backup file…");
      const { data, files } = readBackupZip(new Uint8Array(await file.arrayBuffer()));
      const confirm = confirmText.trim().toUpperCase() === "REPLACE" ? "REPLACE" : undefined;
      try {
        await api("/restore/check", { body: { confirm } });
      } catch (e) {
        setNeedsConfirm(true);
        throw e;
      }
      let i = 0;
      for (const [key, bytes] of files) {
        i++;
        setProgress(`Putting files back: ${i} of ${files.size}`);
        await api(`/restore/file?key=${encodeURIComponent(key)}`, { method: "PUT", body: bytes });
      }
      setProgress("Loading customers and orders…");
      await api("/restore", { body: { confirm, data } });
      setProgress("Restore finished. Log in again with the logins from the backup.");
      setTimeout(() => window.location.assign("/login"), 2500);
    });
  }

  return (
    <>
      <PageTitle>Backup</PageTitle>
      <section className="panel stack">
        <h2>Download a backup</h2>
        <p>
          One file with all your customers, orders, payments, activity, logins and attached files. Keep it somewhere safe and
          private (it includes scrambled passwords). Make one every week or two.
        </p>
        <button className="primary" onClick={makeBackup} disabled={download.busy}>
          Download backup
        </button>
        <ErrorBox message={download.error} />
        {missing.length > 0 && <p className="notice">These files couldn't be found and aren't in the backup: {missing.join(", ")}</p>}
      </section>

      <section className="panel stack">
        <h2>Restore from a backup</h2>
        <p>
          This replaces everything in this shop with what's in the backup file. It's also how you move from a shop computer to the
          cloud. Everyone will need to log in again afterwards, using the logins from the backup.
        </p>
        <p className="muted small">
          Cloud shops: Cloudflare's free plan saves up to 1,000 files a day, so a backup with more files than that needs restoring
          again the next day to finish.
        </p>
        <Field label="Backup file (.zip)">
          <input type="file" accept=".zip,application/zip" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
        {needsConfirm && (
          <Field label='This shop already has customers or orders. Type REPLACE to replace them with the backup.'>
            <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
          </Field>
        )}
        <button className="danger" onClick={doRestore} disabled={!file || restore.busy}>
          Restore this backup
        </button>
        <ErrorBox message={restore.error} />
      </section>
      {progress && (
        <p className="notice" aria-live="polite">
          {progress}
        </p>
      )}
    </>
  );
}
