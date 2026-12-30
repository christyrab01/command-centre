import { Sunrise } from "lucide-react";
import { define, type WidgetProps } from "../../core/widgets";
import { BriefingContent } from "./BriefingContent";
import "./briefing.css";

interface Options {}

function Briefing(_props: WidgetProps<Options>) {
  return <BriefingContent />;
}

export default define<Options>({
  type: "briefing",
  name: "Daily briefing",
  about: "Your quote, weather, appointments, open tasks and top priorities.",
  group: "Everyday",
  icon: Sunrise,
  size: { w: 12, h: 6, minW: 8, minH: 5 },
  options: {},
  Widget: Briefing,
});
