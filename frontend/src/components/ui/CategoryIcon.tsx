import {
  AlarmClock, Baby, Banknote, BookOpen, Briefcase, CalendarDays, Camera, Car, Clapperboard, ClipboardCheck, Code, Coffee,
  Brain, Droplet, Dumbbell, Flag, Footprints, FlaskConical, Folder, Fuel, Gamepad2, Gift, GraduationCap, Heart, HeartPulse, House, Laptop, Leaf,
  Lightbulb, ListChecks, Mail, Moon, Music, Palette, PawPrint, PenLine, Phone, Plane, Presentation, ReceiptText, Rocket,
  Shapes, ShoppingBag, ShoppingBasket, Smartphone, Sparkles, Star, Store, Target, TrendingUp, Trophy, Undo2, Users,
  Utensils, Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Look } from "../../types";

/** Every icon there is, by the name that is stored. */
export const ICONS: Record<string, LucideIcon> = {
  food: Utensils, groceries: ShoppingBasket, transport: Car, home: House, bills: ReceiptText, shopping: ShoppingBag,
  health: HeartPulse, fun: Clapperboard, travel: Plane, education: GraduationCap, personal: Sparkles, gift: Gift,
  other: Shapes, salary: Banknote, business: Store, invest: TrendingUp, refund: Undo2, pet: PawPrint, baby: Baby,
  sport: Dumbbell, phone: Smartphone, coffee: Coffee, fuel: Fuel, music: Music, tools: Wrench, book: BookOpen,
  heart: Heart, star: Star, folder: Folder, work: Briefcase, idea: Lightbulb, code: Code, people: Users, goal: Target,
  nature: Leaf, laptop: Laptop, call: Phone, mail: Mail, calendar: CalendarDays, clock: AlarmClock, write: PenLine,
  list: ListChecks, exam: ClipboardCheck, research: FlaskConical, project: Rocket, talk: Presentation, sleep: Moon,
  camera: Camera, game: Gamepad2, art: Palette, award: Trophy, flag: Flag,
  water: Droplet, walk: Footprints, calm: Brain,
};
/** What you can choose for a category of expenses, seven in a row. */
export const EXPENSE_ICONS = [
  "food", "groceries", "transport", "home", "bills", "shopping", "health",
  "fun", "travel", "education", "personal", "gift", "other", "salary",
  "business", "invest", "refund", "pet", "baby", "sport", "phone",
  "coffee", "fuel", "music", "tools", "book", "heart", "star",
];
/** And for a section of tasks. */
export const SECTION_ICONS = [
  "folder", "work", "education", "book", "exam", "code", "laptop",
  "project", "research", "talk", "write", "idea", "goal", "list",
  "people", "call", "mail", "calendar", "clock", "flag", "award",
  "home", "shopping", "tools", "health", "sport", "sleep", "travel",
  "music", "camera", "game", "art", "nature", "heart", "star",
];
/** And for a habit. */
export const HABIT_ICONS = [
  "goal", "code", "book", "exam", "write", "work", "project",
  "sport", "walk", "health", "water", "food", "sleep", "calm",
  "heart", "nature", "coffee", "phone", "people", "music", "art",
  "game", "home", "invest", "clock", "award", "star", "personal",
];
export const COLOURS = [
  "blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red", "brown", "slate", "olive", "plum", "grey",
];

/** The picture of a category or section, in its own colour. */
export function CategoryIcon({ category }: { category: Look }) {
  const Shape = ICONS[category.icon] ?? Shapes;
  return <span className={`category-icon c-${category.colour}`}><Shape size={20} strokeWidth={1.8} aria-hidden="true" /></span>;
}
