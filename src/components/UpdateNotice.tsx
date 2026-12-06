import { useApi } from "../api";
import TurnOnUpdates, { type UpdatesSetup } from "./TurnOnUpdates";

type VersionInfo = {
  current: string;
  latest: string | null;
  latestNotes: string | null;
  updateAvailable: boolean;
  needsAttention: boolean;
  justUpdatedTo: string | null;
  originalRepo: string | null;
  updatesSetup?: UpdatesSetup;
};

const README_UPDATES = "#updates";

/** Owner-only note on the dashboard about new versions. */
export default function UpdateNotice() {
  const { data, reload } = useApi<VersionInfo>("/version");
  if (!data) return null;
  return (
    <>
      {data.updatesSetup && <TurnOnUpdates setup={data.updatesSetup} onChange={reload} />}
      <VersionNote data={data} />
    </>
  );
}

function VersionNote({ data }: { data: VersionInfo }) {
  const readme = data.originalRepo ? `https://github.com/${data.originalRepo}${README_UPDATES}` : null;

  if (data.updateAvailable && data.needsAttention) {
    return (
      <div className="notice update-notice" role="status">
        <strong>Update needs attention.</strong> Version {data.latest} came out a few days ago but this shop is still on{" "}
        {data.current}. On GitHub, open your copy of the app and look at the <strong>Issues</strong> and <strong>Actions</strong>{" "}
        tabs (an issue called "Update needs attention" explains what to do). You can also run "Auto update" by hand from the
        Actions tab.
        {readme && (
          <>
            {" "}
            <a href={readme} target="_blank" rel="noreferrer">
              How updates work
            </a>
          </>
        )}
      </div>
    );
  }
  if (data.updateAvailable) {
    return (
      <div className="notice update-notice" role="status">
        <strong>New version {data.latest} available.</strong> It installs by itself within a day. To install it now: on GitHub, open
        your copy of the app → Actions → Auto update → Run workflow. (Shop computer installs: run <code>npm run update</code>.)
        {data.latestNotes && (
          <details>
            <summary>What's new</summary>
            <p className="pre">{data.latestNotes}</p>
          </details>
        )}
      </div>
    );
  }
  if (data.justUpdatedTo) {
    return (
      <div className="notice update-notice" role="status">
        <strong>Updated to version {data.justUpdatedTo}.</strong>
        {readme && (
          <>
            {" "}
            <a href={`https://github.com/${data.originalRepo}/releases`} target="_blank" rel="noreferrer">
              See what's new
            </a>
          </>
        )}
      </div>
    );
  }
  return null;
}
