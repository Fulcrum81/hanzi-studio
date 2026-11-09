/**
 * Practice Hanzi — Topics
 * Pre-defined topic groups used to add characters to the collection.
 * Each character belongs to exactly one topic (no overlap).
 */

const TOPICS = [
  {
    id: 'numbers',
    label: { en: 'Numbers', ru: 'Числа' },
    chars: '一二三四五六七八九十百千万亿零半'.split(''),
  },
  {
    id: 'pronouns',
    label: { en: 'Pronouns', ru: 'Местоимения' },
    chars: '你我他她它这那哪什么谁'.split(''),
  },
  {
    id: 'family',
    label: { en: 'Family', ru: 'Семья' },
    chars: '爸妈爷奶兄弟姐妹儿女父母叔姑'.split(''),
  },
  {
    id: 'colors',
    label: { en: 'Colors', ru: 'Цвета' },
    chars: '红黄蓝绿紫黑白灰颜色'.split(''),
  },
  {
    id: 'body',
    label: { en: 'Body', ru: 'Тело' },
    chars: '手头口眼耳鼻舌身心牙腿脚肚子背脸'.split(''),
  },
  {
    id: 'nature',
    label: { en: 'Nature', ru: 'Природа' },
    chars: '天山水火风云雨雪星月花草木石金土海河湖'.split(''),
  },
  {
    id: 'animals',
    label: { en: 'Animals', ru: 'Животные' },
    chars: '猫狗鱼鸟牛马羊鸡鸭鹅猪兔蛇虎龙熊猫猴虫虾蟹'.split(''),
  },
  {
    id: 'food',
    label: { en: 'Food & Drink', ru: 'Еда и напитки' },
    chars: '饭米面茶酒水果菜肉蛋奶包饺'.split(''),
  },
  {
    id: 'transport',
    label: { en: 'Transport', ru: 'Транспорт' },
    chars: '车船飞机路桥站走骑开'.split(''),
  },
  {
    id: 'sports',
    label: { en: 'Sports', ru: 'Спорт' },
    chars: '球跑步跳游泳赛赢输踢打'.split(''),
  },
  {
    id: 'people_places',
    label: { en: 'People & Places', ru: 'Люди и места' },
    chars: '人学门店院城市农村园'.split(''),
  },
];
