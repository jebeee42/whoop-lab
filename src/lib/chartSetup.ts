import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  RadialLinearScale,
  Filler,
  Tooltip,
  Legend,
  BarController,
  LineController,
  RadarController,
} from 'chart.js';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  RadialLinearScale,
  Filler,
  Tooltip,
  Legend,
  BarController,
  LineController,
  RadarController
);

ChartJS.defaults.color = '#8fa399';
ChartJS.defaults.font.family = "'Inter', 'Noto Sans SC', sans-serif";
ChartJS.defaults.font.size = 11;
