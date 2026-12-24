// Loaded only when a chart is first shown, as ECharts is larger than the rest of Hisaab.
import { BarChart, LineChart, PieChart } from "echarts/charts";
import { AriaComponent, GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { init, use } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";

use([BarChart, LineChart, PieChart, AriaComponent, GridComponent, MarkLineComponent, TooltipComponent, CanvasRenderer]);
export { init };
