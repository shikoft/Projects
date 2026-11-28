import { choice, integer, line, requireThat } from './common.js';
import { config } from './seed.js';

// Explicit per-SKU policies. Existing grouped stock (fruit, syrup, milk etc.) remains intact.
// These are proposed extra portions, not a claim that the shop has separate stock for each flavor.
const extra = (name, ingredient, quantity) => ({ name, price: 5000, recipe: { [ingredient]: quantity } });
const fruit = name => extra('Thêm ' + name, 'fruit', 35);
const syrup = name => extra(name, 'syrup', 15);
const extras = {
  shot: extra('Shot espresso', 'bean', 18),
  milk: extra('Thêm sữa tươi', 'milk', 30),
  tea: extra('Thêm trà', 'tea', 3),
  matcha: extra('Thêm matcha', 'matcha', 2),
  syrup: syrup('Thêm syrup'),
  caramel: syrup('Syrup caramel'), vanilla: syrup('Syrup vani'),
  brown: syrup('Syrup đường đen'), mint: syrup('Syrup bạc hà'),
  orange: fruit('cam'), peach: fruit('đào'), lychee: fruit('vải'), mandarin: fruit('quýt'),
  lemon: fruit('chanh'), pineapple: fruit('dứa'), mulberry: fruit('dâu tằm'),
  pomegranate: fruit('lựu'), strawberry: fruit('dâu'), coconut: fruit('dừa'),
  guava: fruit('ổi'), passion: fruit('chanh dây'), mango: fruit('xoài'),
  avocado: fruit('bơ'), blueberry: fruit('việt quất'), dragon: fruit('thanh long'), banana: fruit('chuối'),
};
const presets = {
  "M01": {name: "Espresso", category: "Cà phê", extras: ["shot"]},
  "M02": {name: "Americano", category: "Cà phê", extras: ["shot"]},
  "M03": {name: "Cà phê đen đá", category: "Cà phê", extras: ["shot"]},
  "M04": {name: "Cold brew nguyên bản", category: "Cà phê", extras: ["vanilla"]},
  "M05": {name: "Cold brew cam", category: "Cà phê", extras: ["orange"]},
  "M06": {name: "Latte Cỏ & Khói", category: "Cà phê", extras: ["shot","milk","vanilla"]},
  "M07": {name: "Bạc xỉu", category: "Cà phê", extras: ["milk","shot"]},
  "M08": {name: "Cà phê sữa đá", category: "Cà phê", extras: ["shot","milk"]},
  "M09": {name: "Cà phê muối", category: "Cà phê", extras: ["shot","milk"]},
  "M10": {name: "Cappuccino", category: "Cà phê", extras: ["shot","milk"]},
  "M11": {name: "Latte caramel", category: "Cà phê", extras: ["caramel","shot","milk"]},
  "M12": {name: "Mocha", category: "Cà phê", extras: ["shot","milk","vanilla"]},
  "M13": {name: "Trà đào cam sả", category: "Trà trái cây", extras: ["peach","orange","tea"]},
  "M14": {name: "Trà vải hoa nhài", category: "Trà trái cây", extras: ["lychee","tea"]},
  "M15": {name: "Trà ô long mật ong", category: "Trà trái cây", extras: ["tea","syrup"]},
  "M16": {name: "Trà quýt", category: "Trà trái cây", extras: ["mandarin","tea"]},
  "M17": {name: "Trà chanh vàng", category: "Trà trái cây", extras: ["lemon","tea"]},
  "M18": {name: "Trà dứa nhiệt đới", category: "Trà trái cây", extras: ["pineapple","tea"]},
  "M19": {name: "Trà dâu tằm", category: "Trà trái cây", extras: ["mulberry","tea"]},
  "M20": {name: "Trà hibiscus", category: "Trà trái cây", extras: ["tea","lemon"]},
  "M21": {name: "Trà lựu đỏ", category: "Trà trái cây", extras: ["pomegranate","tea"]},
  "M22": {name: "Trà dâu hoa hồng", category: "Trà trái cây", extras: ["strawberry","tea"]},
  "M23": {name: "Matcha latte", category: "Matcha & sữa", extras: ["matcha","milk","vanilla"]},
  "M24": {name: "Matcha dừa", category: "Matcha & sữa", extras: ["matcha","coconut"]},
  "M25": {name: "Matcha dâu", category: "Matcha & sữa", extras: ["matcha","strawberry","milk"]},
  "M26": {name: "Matcha kem muối", category: "Matcha & sữa", extras: ["matcha","milk"]},
  "M27": {name: "Matcha yến mạch", category: "Matcha & sữa", extras: ["matcha","vanilla"]},
  "M28": {name: "Sữa tươi đường đen", category: "Matcha & sữa", extras: ["brown","milk"]},
  "M29": {name: "Sữa tươi caramel", category: "Matcha & sữa", extras: ["caramel","milk"]},
  "M30": {name: "Hojicha latte", category: "Matcha & sữa", extras: ["milk","vanilla"]},
  "M31": {name: "Sữa tươi vani", category: "Matcha & sữa", extras: ["vanilla","milk"]},
  "M32": {name: "Cacao sữa", category: "Matcha & sữa", extras: ["milk","vanilla"]},
  "M33": {name: "Chocolate kem muối", category: "Matcha & sữa", extras: ["milk","vanilla"]},
  "M34": {name: "Chocolate bạc hà", category: "Matcha & sữa", extras: ["mint","milk"]},
  "M35": {name: "Cam ép", category: "Nước ép & sinh tố", extras: ["orange"]},
  "M36": {name: "Dứa ép", category: "Nước ép & sinh tố", extras: ["pineapple"]},
  "M37": {name: "Ổi ép", category: "Nước ép & sinh tố", extras: ["guava"]},
  "M38": {name: "Nước chanh dây", category: "Nước ép & sinh tố", extras: ["passion"]},
  "M39": {name: "Sinh tố xoài", category: "Nước ép & sinh tố", extras: ["mango","milk"]},
  "M40": {name: "Sinh tố bơ", category: "Nước ép & sinh tố", extras: ["avocado","milk"]},
  "M41": {name: "Sinh tố dâu", category: "Nước ép & sinh tố", extras: ["strawberry","milk"]},
  "M42": {name: "Sinh tố việt quất", category: "Nước ép & sinh tố", extras: ["blueberry","milk"]},
  "M43": {name: "Sinh tố thanh long", category: "Nước ép & sinh tố", extras: ["dragon"]},
  "M44": {name: "Sinh tố chuối dâu", category: "Nước ép & sinh tố", extras: ["banana","strawberry"]},
  "M45": {name: "Bánh tiramisu", category: "Bánh ngọt", extras: []},
  "M46": {name: "Bánh chocolate", category: "Bánh ngọt", extras: []},
  "M47": {name: "Bánh phô mai", category: "Bánh ngọt", extras: []},
  "M48": {name: "Bánh mousse dâu", category: "Bánh ngọt", extras: []},
};
const noTopping = {name:'Không',price:0,recipe:{}};
const na = 'Không áp dụng';
const sizes = [{value:'S',price:0,factor:1},{value:'M',price:6000,factor:1.2},{value:'L',price:12000,factor:1.45}];
export function menuPolicy(p, cfg = {}) {
  const cake = p.category === 'Bánh ngọt';
  const preset = Object.hasOwn(presets, p.id) ? presets[p.id] : null;
  const match = preset && p.name === preset.name && p.category === preset.category;
  const espresso = match && p.id === 'M01';
  const own = cfg.menuOptions && Object.hasOwn(cfg.menuOptions,p.id) ? cfg.menuOptions[p.id] : null;
  const custom = own && own.category === p.category && Array.isArray(own.toppings) ? own.toppings : null;
  const defaults = match ? preset.extras.map(k=>extras[k]) : [];
  return {
    sizes: cake || espresso ? sizes.slice(0,1) : sizes,
    sugar: cake ? [na] : ['0%','50%','100%'],
    ice: cake ? [na] : espresso ? ['Không'] : ['Không','Ít','Vừa'],
    defaultSugar: cake ? na : (espresso || (match && ['M35','M36','M37'].includes(p.id))) ? '0%' : '100%',
    defaultIce: cake ? na : espresso ? 'Không' : 'Vừa',
    toppings: [noTopping, ...(cake ? [] : custom ?? defaults)],
    custom: Boolean(custom) && !cake,
    portion: cake ? 'Theo phần' : espresso ? 'Một shot (size S)' : '',
  };
}
export function publicMenuProduct(p, cfg) {
  const options = menuPolicy(p,cfg);
  return {...p,customization:{...options,
    sizes: options.sizes.map(({factor,...s})=>s),
    toppings: options.toppings.map(({recipe,...t})=>t),
  }};
}
export function selectMenuOptions(p,cfg,input) {
  const policy = menuPolicy(p,cfg);
  const size = policy.sizes.find(s=>s.value===(input.size ?? 'S'));
  requireThat(size, p.name + ': kích cỡ không hợp lệ. Vui lòng chọn lại.');
  const topping = policy.toppings.find(t=>t.name===(input.topping ?? 'Không'));
  requireThat(topping, p.name + ': topping không phù hợp hoặc đã thay đổi. Vui lòng chọn lại.');
  // Legacy carts used these neutral placeholder values for cakes. Canonicalize only those values.
  const cake = p.category === 'Bánh ngọt';
  const rawSugar = cake && input.sugar === '100%' ? na : input.sugar;
  const rawIce = cake && input.ice === 'Vừa' ? na : input.ice;
  const sugar = rawSugar ?? policy.defaultSugar, ice = rawIce ?? policy.defaultIce;
  requireThat(policy.sugar.includes(sugar), p.name + ': mức đường không hợp lệ. Vui lòng chọn lại.');
  requireThat(policy.ice.includes(ice), p.name + ': mức đá không hợp lệ. Vui lòng chọn lại.');
  return {size,topping,sugar,ice};
}
export async function saveProductToppings(tx,b) {
  const p = await tx.one('SELECT id,name,category FROM products WHERE id=?',line(b.id,40));
  requireThat(p,'Không tìm thấy món.',404);
  const cfg = await config(tx);
  const options = {...(cfg.menuOptions || {})};
  if(b.reset === true) delete options[p.id];
  else {
    requireThat(Array.isArray(b.toppings) && b.toppings.length<=12,'Tối đa 12 topping mỗi món.');
    requireThat(p.category !== 'Bánh ngọt' || !b.toppings.length,'Bánh ngọt bán theo phần, không thêm topping.');
    const seen=new Set(), toppings=[];
    for(const row of b.toppings) {
      requireThat(row && typeof row==='object' && !Array.isArray(row),'Topping không hợp lệ.');
      const name=line(row.name,60), key=name.normalize('NFC').toLocaleLowerCase('vi');
      requireThat(key!=='không' && !seen.has(key),'Tên topping bị trùng hoặc không hợp lệ.');
      seen.add(key);
      const ingredient=line(row.ingredient,40);
      requireThat(await tx.one('SELECT id FROM ingredients WHERE id=?',ingredient),'Topping phải liên kết nguyên liệu có trong kho.');
      const quantity=integer(row.quantity,1,10000), price=integer(row.price,0,1000000);
      toppings.push({name,price,recipe:{[ingredient]:quantity}});
    }
    options[p.id]={category:p.category,toppings};
  }
  cfg.menuOptions=options;
  await tx.run('UPDATE config SET data=? WHERE id=?',JSON.stringify(cfg),'store');
}
