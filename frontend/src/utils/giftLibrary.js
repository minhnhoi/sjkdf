/**
 * giftLibrary — Bộ quà tặng ĐỘNG offline (không phụ thuộc CDN).
 *
 * Mỗi gift = emoji lớn + animation CSS. Được render bởi <AnimatedGift/>.
 * Dữ liệu chỉ lưu `giftId` trong Message → nhẹ, không tốn DB.
 *
 * Danh sách được mở rộng lớn (siêu nhiều) để người dùng có nhiều lựa chọn.
 * Các anim hợp lệ (khai báo trong gift.css):
 *  gift-beat, gift-float, gift-spin, gift-swing, gift-pop, gift-shake,
 *  gift-pulse, gift-twinkle, gift-bounce, gift-fly, gift-flicker
 */

const ANIMS = [
  'gift-beat', 'gift-float', 'gift-spin', 'gift-swing', 'gift-pop',
  'gift-shake', 'gift-pulse', 'gift-twinkle', 'gift-bounce', 'gift-fly',
  'gift-flicker',
];

// Bảng màu xoay vòng cho các quà mới
const COLORS = [
  '#ff4d6d', '#ff85a1', '#ff6b6b', '#ff9ff3', '#ffb703', '#ff006e',
  '#ffd60a', '#fef3c7', '#8338ec', '#3a86ff', '#ff006e', '#ffbe0b',
  '#ffd60a', '#4cc9f0', '#06d6a0', '#118ab2', '#f77f00', '#ef476f',
  '#8ecae6', '#c77dff', '#2b2d42', '#ff85a1', '#7f5539', '#3a86ff',
  '#ff5c8a', '#a1c181', '#fcbf49', '#22d3ee', '#f472b6', '#facc15',
  '#34d399', '#60a5fa', '#f87171', '#fb923c', '#a78bfa', '#f9a8d4',
];

// Danh sách quà: [id, emoji, label]. Animation & màu được gán tự động (ổn định theo index).
const BASE = [
  // Tình cảm & lãng mạn
  ['heart-beat',     '❤️',  'Trái tim đập'],
  ['heart-orange',   '🧡',  'Trái tim cam'],
  ['heart-yellow',   '💛',  'Trái tim vàng'],
  ['heart-green',    '💚',  'Trái tim xanh lá'],
  ['heart-blue',     '💙',  'Trái tim xanh dương'],
  ['heart-purple',   '💜',  'Trái tim tím'],
  ['heart-black',    '🖤',  'Trái tim đen'],
  ['heart-white',    '🤍',  'Trái tim trắng'],
  ['heart-brown',    '🤎',  'Trái tim nâu'],
  ['heart-sparkle',  '💖',  'Tim lấp lánh'],
  ['heart-growing',  '💗',  'Tim lớn dần'],
  ['heart-arrow',    '💘',  'Tim mũi tên'],
  ['heart-ribbon',   '💝',  'Tim ruy băng'],
  ['heart-decor',    '💟',  'Tim trang trí'],
  ['heart-double',   '💕',  'Hai tim'],
  ['heart-revolve',  '💞',  'Tim xoay'],
  ['heart-beat2',    '💓',  'Tim rung'],
  ['kiss-blow',      '😘',  'Nụ hôn gió'],
  ['kiss-mark',      '💋',  'Dấu hôn'],
  ['love-letter',    '💌',  'Thư tình'],
  ['couple-kiss',    '💏',  'Hôn nhau'],
  ['couple-heart',   '💑',  'Cặp đôi'],
  ['ring',           '💍',  'Nhẫn cưới'],
  ['engagement',     '💐',  'Bó hoa cưới'],

  // Hoa & thiên nhiên
  ['rose-spin',      '🌹',  'Hoa hồng xoay'],
  ['tulip',          '🌷',  'Hoa tulip'],
  ['sunflower',      '🌻',  'Hoa hướng dương'],
  ['hibiscus',       '🌺',  'Dâm bụt'],
  ['blossom',        '🌸',  'Hoa anh đào'],
  ['bouquet',        '💐',  'Bó hoa'],
  ['white-flower',   '💮',  'Hoa trắng'],
  ['leaf',           '🍃',  'Lá bay'],
  ['four-leaf',      '🍀',  'Cỏ bốn lá'],
  ['seedling',       '🌱',  'Mầm cây'],
  ['sun',            '☀️',  'Mặt trời'],
  ['moon',           '🌙',  'Trăng lưỡi liềm'],
  ['stars-night',    '🌌',  'Ngân hà'],
  ['rainbow',        '🌈',  'Cầu vồng'],
  ['snowman',        '⛄',  'Người tuyết'],
  ['snowflake',      '❄️',  'Bông tuyết'],
  ['cloud',          '☁️',  'Đám mây'],
  ['fire',           '🔥',  'Lửa cháy'],
  ['ocean',          '🌊',  'Sóng biển'],

  // Ngôi sao & lấp lánh
  ['star-shine',     '⭐',  'Ngôi sao'],
  ['star-glow',      '🌟',  'Sao sáng'],
  ['star-shoot',     '🌠',  'Sao băng'],
  ['sparkles',       '✨',  'Lấp lánh'],
  ['dizzy',          '💫',  'Chóng mặt'],
  ['comet',          '☄️',  'Sao chổi'],

  // Tiệc tùng
  ['party-pop',      '🎉',  'Chúc mừng'],
  ['confetti',       '🎊',  'Pháo hoa giấy'],
  ['fireworks',      '🎆',  'Pháo hoa'],
  ['sparkler',       '🎇',  'Pháo sáng'],
  ['balloon',        '🎈',  'Bóng bay'],
  ['ribbon-bow',     '🎀',  'Nơ hồng'],
  ['gift-shake',     '🎁',  'Quà tặng'],
  ['cake-pop',       '🎂',  'Bánh sinh nhật'],
  ['cake-slice',     '🍰',  'Bánh kem'],
  ['cupcake',        '🧁',  'Cupcake'],
  ['champagne',      '🍾',  'Champagne'],
  ['cheers',         '🥂',  'Cụng ly'],
  ['beer',           '🍺',  'Bia mừng'],
  ['cocktail',       '🍹',  'Cocktail'],
  ['pinata',         '🪅',  'Piñata'],
  ['party-hat',      '🥳',  'Mặt tiệc'],

  // Danh dự & vinh danh
  ['trophy',         '🏆',  'Cúp vàng'],
  ['gold-medal',     '🥇',  'Huy chương vàng'],
  ['silver-medal',   '🥈',  'Huy chương bạc'],
  ['bronze-medal',   '🥉',  'Huy chương đồng'],
  ['military',       '🎖️', 'Huy chương quân đội'],
  ['sports-medal',   '🏅',  'Huy chương thể thao'],
  ['crown',          '👑',  'Vương miện'],
  ['gem',            '💎',  'Kim cương'],
  ['ring2',          '💍',  'Nhẫn quý'],

  // Tiền tài
  ['money-fly',      '💸',  'Tiền bay'],
  ['money-bag',      '💰',  'Túi tiền'],
  ['dollar',         '💵',  'Đô la'],
  ['yen',            '💴',  'Yên'],
  ['euro',           '💶',  'Euro'],
  ['pound',          '💷',  'Bảng Anh'],
  ['coin',           '🪙',  'Xu vàng'],
  ['gem-stone',      '💠',  'Đá quý'],
  ['credit-card',    '💳',  'Thẻ tín dụng'],

  // Cảm xúc & phản ứng
  ['thumbs-up',      '👍',  'Tuyệt vời'],
  ['thumbs-down',    '👎',  'Không hay'],
  ['clap',           '👏',  'Vỗ tay'],
  ['ok-hand',        '👌',  'Oke'],
  ['pray',           '🙏',  'Cảm ơn'],
  ['muscle',         '💪',  'Cố lên'],
  ['peace',          '✌️', 'Peace'],
  ['love-you',       '🤟',  'I love you'],
  ['rock-on',        '🤘',  'Rock on'],
  ['fingers-cross',  '🤞',  'Chúc may mắn'],
  ['high-five',      '🙌',  'Đập tay'],
  ['handshake',      '🤝',  'Bắt tay'],
  ['salute',         '🫡',  'Chào'],
  ['heart-hands',    '🫶',  'Tay trái tim'],

  // Động vật dễ thương
  ['cat-love',       '😻',  'Mèo yêu'],
  ['dog',            '🐶',  'Cún cưng'],
  ['bunny',          '🐰',  'Thỏ'],
  ['panda',          '🐼',  'Gấu trúc'],
  ['bear',           '🐻',  'Gấu nâu'],
  ['polar-bear',     '🐻‍❄️', 'Gấu bắc cực'],
  ['fox',            '🦊',  'Cáo'],
  ['tiger',          '🐯',  'Hổ'],
  ['lion',           '🦁',  'Sư tử'],
  ['unicorn',        '🦄',  'Kỳ lân'],
  ['dragon',         '🐉',  'Rồng'],
  ['dolphin',        '🐬',  'Cá heo'],
  ['whale',          '🐳',  'Cá voi'],
  ['butterfly',      '🦋',  'Bươm bướm'],
  ['ladybug',        '🐞',  'Bọ rùa'],
  ['owl',            '🦉',  'Cú'],
  ['penguin',        '🐧',  'Cánh cụt'],
  ['duck',           '🦆',  'Vịt'],
  ['chick',          '🐥',  'Gà con'],

  // Ẩm thực
  ['coffee',         '☕',  'Cà phê'],
  ['tea',            '🍵',  'Trà xanh'],
  ['boba',           '🧋',  'Trà sữa'],
  ['ice-cream',      '🍦',  'Kem'],
  ['pizza',          '🍕',  'Pizza'],
  ['burger',         '🍔',  'Burger'],
  ['ramen',          '🍜',  'Mì ramen'],
  ['sushi',          '🍣',  'Sushi'],
  ['donut',          '🍩',  'Donut'],
  ['chocolate',      '🍫',  'Chocolate'],
  ['candy',          '🍬',  'Kẹo'],
  ['lollipop',       '🍭',  'Kẹo mút'],

  // Đồ chơi & sở thích
  ['teddy',          '🧸',  'Gấu bông'],
  ['games',          '🎮',  'Game'],
  ['dice',           '🎲',  'Xúc xắc'],
  ['guitar',         '🎸',  'Guitar'],
  ['piano',          '🎹',  'Piano'],
  ['mic',            '🎤',  'Micro'],
  ['headphones',     '🎧',  'Tai nghe'],
  ['music-note',     '🎵',  'Nốt nhạc'],
  ['music-notes',    '🎶',  'Bản nhạc'],
  ['camera',         '📷',  'Máy ảnh'],
  ['clapper',        '🎬',  'Điện ảnh'],
  ['art',            '🎨',  'Nghệ thuật'],
  ['book',           '📚',  'Sách vở'],

  // Phương tiện & phiêu lưu
  ['rocket',         '🚀',  'Tên lửa'],
  ['ufo',            '🛸',  'Đĩa bay'],
  ['airplane',       '✈️',  'Máy bay'],
  ['helicopter',     '🚁',  'Trực thăng'],
  ['car-sport',      '🏎️',  'Xe đua'],
  ['ship',           '🚢',  'Tàu thuỷ'],
  ['yacht',          '🛥️',  'Du thuyền'],
  ['motorbike',      '🏍️',  'Mô tô'],

  // Đặc biệt / Thần kỳ
  ['magic-wand',     '🪄',  'Đũa phép'],
  ['crystal-ball',   '🔮',  'Cầu pha lê'],
  ['genie',          '🧞',  'Thần đèn'],
  ['angel',          '👼',  'Thiên thần'],
  ['fairy',          '🧚',  'Tiên nữ'],
  ['sparkle-heart',  '💖',  'Trái tim thần kỳ'],
  ['lucky-cat',      '🐱‍👤', 'Mèo may mắn'],
  ['fortune-cookie', '🥠',  'Bánh may mắn'],
  ['red-envelope',   '🧧',  'Bao lì xì'],
  ['lantern',        '🏮',  'Đèn lồng'],
  ['tanabata',       '🎋',  'Cây điều ước'],
  ['bell',           '🔔',  'Chuông'],

  // 100 điểm & huy hiệu vui
  ['hundred',        '💯',  '100 điểm'],
  ['ok',             '🆗',  'OK'],
  ['new',            '🆕',  'Mới!'],
  ['top',            '🔝',  'TOP'],
  ['cool',           '🆒',  'Cool'],
  ['free',           '🆓',  'Miễn phí'],
];

export const GIFTS = BASE.map(([id, emoji, label], i) => ({
  id,
  emoji,
  label,
  anim: ANIMS[i % ANIMS.length],
  color: COLORS[i % COLORS.length],
}));

// Guard trùng id (nếu tương lai thêm nhầm)
const _seen = new Set();
for (const g of GIFTS) {
  if (_seen.has(g.id)) {
    // eslint-disable-next-line no-console
    console.warn('[giftLibrary] duplicate id:', g.id);
  }
  _seen.add(g.id);
}

export const GIFT_MAP = new Map(GIFTS.map((g) => [g.id, g]));
export const GIFT_COUNT = GIFTS.length;
