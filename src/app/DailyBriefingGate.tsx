import { useEffect, useState } from "react";
import { chooseDailyQuote } from "../core/briefing";
import { dayKey } from "../core/format";
import { useConfig } from "../core/store";
import { Dialog } from "../ui";
import { openSettings } from "./commands";
import { BriefingContent } from "../widgets/briefing/BriefingContent";

export function DailyBriefingGate() {
  const briefing = useConfig((state) => state.briefing);
  const patch = useConfig((state) => state.patch);
  const [open, setOpen] = useState(false);
  const today = dayKey(new Date());

  useEffect(() => {
    if (!briefing.showOnStartup || briefing.lastShownDay === today) return;
    const quote = chooseDailyQuote(briefing, today);
    patch({
      briefing: {
        ...briefing,
        lastShownDay: today,
        quoteDay: quote.quoteDay,
        quoteId: quote.quoteId,
        quoteHistory: quote.quoteHistory,
      },
    });
    setOpen(true);
  }, [briefing, patch, today]);

  if (!open) return null;
  return (
    <Dialog
      title="Your daily briefing"
      close={() => setOpen(false)}
      footer={<>
        <button className="btn plain" onClick={() => { setOpen(false); openSettings(); }}>Customise briefing</button>
        <button className="btn main" data-first onClick={() => setOpen(false)}>Continue to dashboard</button>
      </>}
    >
      <BriefingContent autoRead={briefing.speakOnStartup} />
    </Dialog>
  );
}
