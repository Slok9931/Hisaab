import {
  Baby, Banknote, BookOpen, Briefcase, Car, Clapperboard, Code, Coffee, Dumbbell, Folder, Fuel, Gift, GraduationCap, Heart, HeartPulse, House, Leaf,
  Lightbulb, Music, PawPrint, Plane, ReceiptText, Shapes, ShoppingBag, ShoppingBasket, Smartphone, Sparkles, Star, Store,
  Target, TrendingUp, Undo2, Users, Utensils, Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Look } from "../../types";

export const ICONS: Record<string, LucideIcon> = {
  food: Utensils, groceries: ShoppingBasket, transport: Car, home: House, bills: ReceiptText, shopping: ShoppingBag,
  health: HeartPulse, fun: Clapperboard, travel: Plane, education: GraduationCap, personal: Sparkles, gift: Gift,
  other: Shapes, salary: Banknote, business: Store, invest: TrendingUp, refund: Undo2, pet: PawPrint, baby: Baby,
  sport: Dumbbell, phone: Smartphone, coffee: Coffee, fuel: Fuel, music: Music, tools: Wrench, book: BookOpen,
  heart: Heart, star: Star, folder: Folder, work: Briefcase, idea: Lightbulb, code: Code, people: Users, goal: Target,
  nature: Leaf,
};
export const COLOURS = [
  "blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red", "brown", "slate", "olive", "plum", "grey",
];

/** The picture of a category or section, in its own colour. */
export function CategoryIcon({ category }: { category: Look }) {
  const Shape = ICONS[category.icon] ?? Shapes;
  return <span className={`category-icon c-${category.colour}`}><Shape size={20} strokeWidth={1.8} aria-hidden="true" /></span>;
}
