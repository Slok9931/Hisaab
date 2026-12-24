import {
  Baby, Banknote, BookOpen, Car, Clapperboard, Coffee, Dumbbell, Fuel, Gift, GraduationCap, Heart, HeartPulse, House,
  Music, PawPrint, Plane, ReceiptText, Shapes, ShoppingBag, ShoppingBasket, Smartphone, Sparkles, Star, Store,
  TrendingUp, Undo2, Utensils, Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CategoryDetails } from "../../types";

export const ICONS: Record<string, LucideIcon> = {
  food: Utensils, groceries: ShoppingBasket, transport: Car, home: House, bills: ReceiptText, shopping: ShoppingBag,
  health: HeartPulse, fun: Clapperboard, travel: Plane, education: GraduationCap, personal: Sparkles, gift: Gift,
  other: Shapes, salary: Banknote, business: Store, invest: TrendingUp, refund: Undo2, pet: PawPrint, baby: Baby,
  sport: Dumbbell, phone: Smartphone, coffee: Coffee, fuel: Fuel, music: Music, tools: Wrench, book: BookOpen,
  heart: Heart, star: Star,
};
export const COLOURS = [
  "blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red", "brown", "slate", "olive", "plum", "grey",
];

/** A category's picture in its own colour. */
export function CategoryIcon({ category }: { category: Pick<CategoryDetails, "icon" | "colour"> }) {
  const Shape = ICONS[category.icon] ?? Shapes;
  return <span className={`category-icon c-${category.colour}`}><Shape size={20} strokeWidth={1.8} aria-hidden="true" /></span>;
}
