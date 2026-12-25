import type { Macros } from "./types";

/** Something to eat, with what one `unit` of it has. */
export interface KnownFood extends Macros {
  name: string;
  unit: string;
  /** What one weighs, or null if that isn't known. For drinks, millilitres. */
  grams: number | null;
}

// Usual values for a usual portion. Recipes differ, so these are only good estimates.
// Name (other names) | unit | grams | kcal | protein | carbs | fat
const TABLE = `
Roti (chapati, phulka)|piece|40|110|3.5|22|1
Paratha|piece|80|260|5|36|10
Aloo paratha|piece|120|300|6|45|11
Paneer paratha|piece|130|340|12|40|15
Naan|piece|90|270|8|46|6
Puri|piece|25|100|1.5|11|5.5
Bhatura|piece|80|270|6|38|10
Rice (chawal)|katori|150|195|4|42|0.5
Brown rice|katori|150|170|4|36|1.3
Jeera rice|katori|150|230|4|43|5
Curd rice|bowl|200|220|6|36|6
Lemon rice|bowl|200|300|5|50|9
Veg biryani|plate|300|450|10|70|14
Chicken biryani|plate|350|600|32|72|20
Fried rice|plate|300|480|10|72|16
Khichdi|bowl|200|230|8|40|4
Dal|katori|150|150|9|22|3
Dal makhani|katori|150|230|9|22|12
Rajma|katori|150|190|10|28|4
Chole (chana masala)|katori|150|210|10|30|6
Sambar|katori|150|100|5|15|2.5
Rasam|katori|150|40|1.5|6|1
Kadhi|katori|150|130|5|12|7
Curd (dahi, yogurt)|katori|100|62|3.5|4.7|3.3
Greek yogurt|cup|150|140|14|6|7
Raita|katori|100|70|3|6|3.5
Paneer|serving|100|290|18|4|23
Palak paneer|katori|150|230|11|8|17
Paneer butter masala|katori|150|320|11|12|25
Shahi paneer|katori|150|320|11|12|25
Matar paneer|katori|150|230|10|13|15
Mixed vegetables (sabzi, sabji)|katori|150|130|3|15|7
Aloo gobi|katori|150|140|3|18|7
Aloo sabzi|katori|150|160|3|24|6
Bhindi|katori|100|110|2|9|7
Baingan bharta|katori|150|120|3|12|7
Chicken breast|serving|100|165|31|0|3.6
Chicken curry|katori|150|240|22|7|14
Butter chicken|katori|150|320|20|9|23
Tandoori chicken|piece|100|190|25|3|8
Mutton curry|katori|150|290|22|6|20
Fish curry|katori|150|200|20|6|11
Fried fish|piece|100|220|19|8|12
Egg (boiled egg, eggs, anda)|piece|50|78|6.3|0.6|5.3
Egg white|piece|33|17|3.6|0.2|0.1
Omelette|2 eggs|120|190|13|2|15
Egg curry|katori|180|230|14|8|16
Tofu|serving|100|120|13|3|7
Soya chunks|dry serving|50|172|26|16.5|0.3
Idli|piece|40|58|2|12|0.3
Dosa|piece|90|170|4|29|4
Masala dosa|piece|160|290|6|45|10
Uttapam|piece|120|210|6|35|5
Vada|piece|45|135|4|13|7
Upma|bowl|200|250|6|38|8
Poha|bowl|180|250|5|43|7
Dhokla|piece|40|65|3|10|1.7
Besan chilla|piece|80|150|7|17|6
Moong chilla|piece|80|130|8|17|3.5
Samosa|piece|80|260|4|28|15
Kachori|piece|60|220|4|24|12
Pakora|piece|20|60|1.5|5|3.8
Pav bhaji|plate|300|450|11|62|18
Vada pav|piece|130|300|7|40|13
Pani puri (golgappa)|piece|20|35|0.7|5|1.3
Bhel puri|plate|150|250|6|40|8
Maggi (noodles, instant noodles)|packet|70|310|7|44|12
Chowmein|plate|250|400|9|58|15
Veg momos (momos, momo)|piece|25|40|1.3|6|1.2
Chicken momos|piece|25|45|2.5|5|1.6
Veg burger (burger)|piece|150|350|9|45|15
Chicken burger|piece|170|430|21|41|20
Pizza|slice|105|270|11|33|10
French fries (fries)|serving|115|340|4|44|16
Pasta|plate|250|400|13|60|12
Veg sandwich (sandwich)|piece|130|250|8|35|9
Grilled cheese sandwich|piece|130|350|13|34|18
Veg roll (kathi roll)|piece|160|330|8|44|14
Chicken roll|piece|180|400|21|40|17
Shawarma|piece|200|450|26|42|20
Bread|slice|28|72|2.4|13.5|1
Brown bread|slice|28|69|3|12|1
Butter|tsp|5|36|0|0|4
Ghee|tsp|5|45|0|0|5
Oil|tbsp|14|120|0|0|14
Cheese slice|slice|20|60|3.5|1|4.7
Peanut butter|tbsp|16|95|4|3.5|8
Jam|tbsp|20|52|0|13|0
Oats|dry serving|40|150|5.2|26|2.7
Cornflakes|bowl|30|112|2|25|0.2
Muesli|bowl|50|195|5|35|4
Milk|glass|250|150|8|12|7.5
Tea (chai)|cup|150|70|2|10|2.5
Coffee|cup|150|80|2.5|11|3
Black coffee|cup|150|2|0.3|0|0
Green tea|cup|150|2|0|0|0
Lassi|glass|250|220|7|32|7
Buttermilk (chaas, chhaas)|glass|250|60|3|6|2
Banana shake|glass|250|230|8|38|6
Whey protein (whey, protein shake, protein powder)|scoop|30|120|24|3|1.5
Protein bar|bar|60|220|20|22|7
Banana|piece|118|105|1.3|27|0.4
Apple|piece|180|95|0.5|25|0.3
Orange|piece|130|62|1.2|15|0.2
Mango|cup|165|99|1.4|25|0.6
Grapes|bowl|150|104|1|27|0.2
Watermelon|bowl|150|46|1|11.5|0.2
Papaya|bowl|145|62|0.7|16|0.4
Pomegranate|bowl|100|83|1.7|19|1.2
Guava|piece|100|68|2.6|14|1
Pineapple|bowl|150|75|0.8|20|0.2
Almonds (badam)|piece|1.2|7|0.25|0.26|0.6
Cashews (kaju)|piece|1.6|9|0.3|0.5|0.7
Walnuts (akhrot)|handful|28|185|4.3|3.9|18.5
Peanuts (moongfali)|handful|28|160|7|5|14
Raisins (kishmish)|tbsp|10|30|0.3|8|0
Dates (khajur)|piece|8|23|0.2|6|0
Roasted chana|handful|30|110|6|17|1.7
Makhana|bowl|20|75|2|14|1
Sprouts|bowl|150|90|7|14|0.5
Salad|bowl|150|35|1.5|7|0.2
Cucumber|piece|200|30|1.3|7|0.2
Boiled potato|piece|150|130|3|30|0.2
Sweet potato|piece|130|112|2|26|0.1
Sweet corn (corn)|cup|150|130|5|28|2
Soup|bowl|200|90|3|14|2.5
Gulab jamun|piece|50|150|2|25|5
Rasgulla|piece|50|105|2|23|0.5
Jalebi|piece|40|150|1|24|6
Kheer|katori|150|200|5|30|7
Halwa|katori|100|300|3|40|14
Ladoo (laddu)|piece|40|180|3|22|9
Barfi|piece|35|150|3|18|7.5
Ice cream|scoop|65|135|2.3|16|7
Chocolate|bar|40|215|3|24|12
Cake|slice|80|290|4|42|12
Biscuit (biscuits)|piece|8|38|0.5|5.5|1.6
Namkeen|handful|30|165|3|14|11
Chips|packet|30|160|2|15|10
Popcorn|bowl|25|110|2.5|15|5
Cola (coke, pepsi, soft drink)|can|330|139|0|35|0
Juice|glass|250|115|1|27|0.3
Energy drink|can|250|113|1|28|0
Coconut water|glass|240|45|1.7|9|0.5
Sugar|tsp|4|16|0|4|0
Honey|tbsp|21|64|0|17|0
`;

/** The foods Hisaab knows, with other names for them. */
export const FOODS: (KnownFood & { also: string[] })[] = TABLE.trim().split("\n").map((line) => {
  const [names, unit, ...numbers] = line.split("|");
  const [, name, also = ""] = /^(.*?)(?: \((.*)\))?$/.exec(names)!;
  const [grams, kcal, protein, carbs, fat] = numbers.map(Number);
  return { name, also: also ? also.split(", ") : [], unit, grams, kcal, protein, carbs, fat };
});
