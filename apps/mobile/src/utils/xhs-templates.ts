export type XhsSceneId =
  | 'dorm-night'
  | 'inter-campus'
  | 'winter-break'
  | 'movie-drought'
  | 'horror-courage'
  | 'watch-style-debate'
  | 'no-more-321'
  | 'screen-share-pain'
  | 'cross-device-rant'
  | 'bestie-watch-buddy'
  | 'couple-ritual'
  | 'newyear-online-date';

export interface XhsPairedPost {
  /** Native short headline for Xiaohongshu "写文字" auto-cover. */
  cover: string;
  /** Handcrafted human body (naturally varied short / medium / story lengths). Optional `{m}` token becomes 《片名》. */
  body: string;
  /** Override movie pool when `{m}` is present. */
  moviePool?: 'general' | 'thriller' | 'binge';
}

export interface XhsSceneTemplate {
  id: XhsSceneId;
  label: string;
  posts: readonly XhsPairedPost[];
  tagPool: readonly string[];
}

export interface GeneratedXhsNote {
  sceneId: XhsSceneId;
  sceneLabel: string;
  coverText: string;
  body: string;
  usedMovie: string;
}

export const XHS_GENERAL_MOVIES: readonly string[] = [
  '时空恋旅人',
  '疯狂动物城',
  '怦然心动',
  '寻梦环游记',
  '海街日记',
  '绿皮书',
  '爱在黎明破晓前',
  '真爱至上',
  '千与千寻',
  '哈利·波特',
  '情书',
  '触不可及',
  '小鬼当家',
  '罗马假日',
  '楚门的世界',
  '傲慢与偏见',
  '花束般的恋爱',
  '夏洛特烦恼',
  '当幸福来敲门',
  '星际穿越',
  '查理和巧克力工厂',
  '飞屋环游记',
  '白日梦想家',
  '大话西游',
  '西虹市首富',
  '你的名字',
  '哈尔的移动城堡',
  '忠犬八公的故事',
  '肖申克的救赎',
  '哪吒之魔童降世',
];

export const XHS_BINGE_SHOWS: readonly string[] = [
  '请回答1988',
  '武林外传',
  '甄嬛传',
  '老友记',
  '生活大爆炸',
  '摩登家庭',
  '家有儿女',
  '知否知否',
  '漫长的季节',
  '琅琊榜',
  '爱情公寓',
  '苍兰诀',
  '卿卿日常',
  '去有风的地方',
];

export const XHS_THRILLER_MOVIES: readonly string[] = [
  '看不见的客人',
  '忌日快乐',
  '利刃出鞘',
  '逃出绝命镇',
  '禁闭岛',
  '致命ID',
  '招魂',
  '寂静之地',
  '釜山行',
  '误杀',
  '唐人街探案',
  '死神来了',
  '咒怨',
  '网络谜踪',
];

export const XHS_SAMPLE_MOVIES: readonly string[] = [
  ...XHS_GENERAL_MOVIES,
  ...XHS_BINGE_SHOWS,
  ...XHS_THRILLER_MOVIES,
];

const GENERIC_PAGE_TITLE_PATTERN = /^(?:首页|主页|发现|推荐|搜索|登录|注册|设置|历史|片单|异起看|影视内容|当前视频|正在播放|播放页|全部|电影|电视剧|综艺|动漫|番剧|短剧|loading|about:blank|new tab|untitled|bilibili|哔哩哔哩|腾讯视频|爱奇艺|优酷|芒果tv).*$/i;
const DIRTY_RAW_VIDEO_PATTERN = /(?:一口气看完|reaction|解说|吐槽|盘点|剪辑|混剪|vlog|实况|攻略|测评|教程|开箱|翻唱|直播回放|恐怖版)/i;
const DIRTY_MOVIE_TITLE_PATTERN = /(?:全\s*\d+\s*[集话期季部]|第\s*\d+\s*[集话期季部回]|更新至|ep\s*\d+|s\d+e\d+|全集|合集|大结局|高清|超清|蓝光|4k|1080p|720p|bd|hd|中字|双语|国语|粤语|未删减|无删减|抢先版|完整版|正片|预告|花絮|纯享|现场|live|mv|pv|mad|amv|\bcut\b)/i;

export function sanitizeRoomMovieTitle(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  if (DIRTY_RAW_VIDEO_PATTERN.test(raw)) return '';
  const cleaned = raw
    .replace(/_哔哩哔哩_bilibili.*$/i, '')
    .replace(/[_-]\s*(?:腾讯视频|优酷|爱奇艺|芒果TV|咪咕视频|乐视|搜狐视频|西瓜视频).*$/i, '')
    .replace(/【[^】]*】|\[[^\]]*\]/g, '')
    .replace(/[（(][^）)]*(?:高清|蓝光|中字|国语|粤语|未删减|完整版|4k|1080p|720p|第\d+集|全\d+集)[^）)]*[）)]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 2 || cleaned.length > 16) return '';
  if (/^https?:\/\//i.test(cleaned) || /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleaned)) return '';
  if (/[|｜/]/.test(cleaned) || cleaned.split(' ').length >= 3) return '';
  if (GENERIC_PAGE_TITLE_PATTERN.test(cleaned) || DIRTY_MOVIE_TITLE_PATTERN.test(cleaned)) return '';
  return cleaned;
}

function formatBookTitle(raw: string): string {
  const clean = raw.trim().replace(/^[《「『"']+|[》」』"']+$/g, '');
  return clean ? `《${clean}》` : '';
}

function hashSeed(seed: number, salt: number): number {
  let x = (Math.floor(seed) ^ Math.imul(salt + 1, 2654435761)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function pickByHash<T>(items: readonly T[], seed: number, salt: number): T {
  return items[hashSeed(seed, salt) % items.length];
}

function resolveMovieToken(
  poolKind: XhsPairedPost['moviePool'],
  explicitMovie: string,
  seed: number,
): string {
  const cleanExplicit = explicitMovie.trim().replace(/^[《「『"']+|[》」』"']+$/g, '');
  if (cleanExplicit && poolKind !== 'thriller') return formatBookTitle(cleanExplicit);

  const pool = poolKind === 'thriller'
    ? XHS_THRILLER_MOVIES
    : poolKind === 'binge'
      ? XHS_BINGE_SHOWS
      : XHS_GENERAL_MOVIES;
  return formatBookTitle(pickByHash(pool, seed, 23));
}

/**
 * Pick 0, 1, or 2 casual lifestyle tags (never forcing #异起看).
 * ~15% no tag, ~45% 1 tag, ~40% 2 tags — mirrors real organic Xiaohongshu posts.
 */
function pickNaturalTags(tagPool: readonly string[], seed: number): string {
  if (!tagPool.length) return '';
  const roll = hashSeed(seed, 31) % 20;
  if (roll < 3) return '';
  const count = roll < 12 ? 1 : Math.min(2, tagPool.length);
  const picked: string[] = [];
  const start = hashSeed(seed, 37) % tagPool.length;
  const step = tagPool.length > 2 ? (hashSeed(seed, 41) % 2) + 1 : 1;
  for (let i = 0; picked.length < count && i < tagPool.length * 2; i++) {
    const candidate = tagPool[(start + i * step) % tagPool.length];
    if (!picked.includes(candidate)) picked.push(candidate);
  }
  return picked.join(' ');
}

/**
 * 12 scenes × 7 handcrafted paired posts = 84 authentic, non-spliced human notes.
 * - Female-leaning XHS perspective (~65% girlfriend/ritual details, ~35% neutral)
 * - Natural length distribution: short (25–42 chars), medium (45–75 chars), and
 *   warm story-style (75–110 chars with natural line breaks)
 * - Soft product hooks (sync pause, voice chat, cross-device, couple watchlist, hug/poke,
 *   mini-games, fireworks) distributed gently—at most 1 detail per note, zero ad-speak
 */
export const XHS_SCENES: readonly XhsSceneTemplate[] = [
  {
    id: 'dorm-night',
    label: '同校宿舍',
    tagPool: ['#大学生恋爱', '#宿舍日常', '#校园恋爱', '#情侣日常'],
    posts: [
      {
        cover: '同校但晚上回各自宿舍，大家都跟男朋友干嘛呀',
        body: '十点回寝熄灯后还是见不到面，昨晚缩床帘里用异起看跟男朋友连麦刷剧，差点笑出声吵醒室友哈哈',
      },
      {
        cover: '宿舍熄灯后和男朋友连麦看剧，怎么做到不笑出声',
        body: '刚在异起看一起刷{m}，嘴捂死还是笑到床板抖，上铺室友差点以为我抽风',
        moviePool: 'binge',
      },
      {
        cover: '同校住不同宿舍楼，晚上真的像在谈异地恋',
        body: '白天一起吃食堂，晚上十点各回各寝就见不到人了。\n最近养成一个习惯，洗完澡拉上床帘进异起看房间，戴着耳机一边听男朋友声音一边放两集下饭剧，哪怕各在各自宿舍也觉得好安心。',
      },
      {
        cover: '室友全睡了，躲被窝跟对象看剧有什么安静点的片',
        body: '开着异起看想找部不会突然爆笑的剧，不然真憋不住，求推点节奏舒服的',
      },
      {
        cover: '男朋友在宿舍打完游戏，乖乖来陪我看剧了',
        body: '约好每天十一点半他打完两把游戏就进异起看房间，拉着他一起看{m}，一边吐槽一边还能顺手点个抱抱，女生真的很容易被这种小事哄开心。',
        moviePool: 'general',
      },
      {
        cover: '回宿舍拉上床帘戴耳机，和男票同步看电影太舒服了',
        body: '刚跟男票在异起看刷完{m}，谁按暂停两边一起停，关了灯窝被窝小声聊剧情，比去电影院还自在',
        moviePool: 'general',
      },
      {
        cover: '大学谈恋爱晚上各自回寝，睡前一般怎么腻歪呀',
        body: '不想干发消息聊到词穷，现在每晚睡前在异起看连麦放半集老剧，看完互道晚安刚好睡觉，你们回宿舍都干嘛？',
      },
    ],
  },
  {
    id: 'inter-campus',
    label: '异校恋',
    tagPool: ['#异校恋', '#大学生异地恋', '#异地恋日常', '#大学生恋爱'],
    posts: [
      {
        cover: '不在同一所大学，晚上靠啥维持黏糊劲啊',
        body: '平时上课忙只能周末坐高铁见，周中晚上基本靠在异起看连麦看电影撑着，大家异校都怎么过？',
      },
      {
        cover: '异校恋平时见不到面，打完视频还能干点啥',
        body: '光发消息越聊越干，最近改每晚在异起看同步追{m}，总算有共同话题了',
        moviePool: 'binge',
      },
      {
        cover: '高铁两小时的异校恋，终于找到不冷场的晚上安排',
        body: '以前打视频聊完今天吃了啥就大眼瞪小眼。\n现在一周约两晚各自点杯同款奶茶，在异起看开个房间连麦看部电影，看完不困再玩两把里面的默契小游戏，感觉距离一下没那么远了。',
      },
      {
        cover: '跨校谈恋爱不想天天干聊，求点线上约会点子',
        body: '目前基本固定和男朋友在异起看连麦刷剧，除了看电影大家晚上还一起干嘛呀',
      },
      {
        cover: '一个在南边一个在北边，异校恋靠每晚连麦续命',
        body: '昨晚刚从图书馆回宿舍，跟男朋友在异起看一起刷完{m}。我躺床上戴耳机他坐书桌开电脑，画面同步进度也稳，也算并排看过一场了。',
        moviePool: 'general',
      },
      {
        cover: '异校恋一周见一次，平时晚上好想他怎么办',
        body: '这阵子晚上各买点小零食进异起看同步追剧，听着对面在麦里笑，没那么空落落了',
      },
      {
        cover: '大学不在一个学校，你们都怎么跟男朋友一起看剧',
        body: '之前试过共享屏幕糊到不行，现在换异起看顺手多了，就是每次挑片要纠结十分钟哈哈',
      },
    ],
  },
  {
    id: 'winter-break',
    label: '放假变异地',
    tagPool: ['#寒假异地恋', '#大学生异地恋', '#异地恋', '#放假日常'],
    posts: [
      {
        cover: '放寒假第一晚，刚从天天见秒变异地恋',
        body: '考完试各自买票回家突然好不适应，昨晚拉男朋友在异起看连麦看了场电影才踏实点',
      },
      {
        cover: '一放假全员秒变异地恋，在家除了打视频还能干嘛',
        body: '回家第一晚对着天花板发呆，刚约好每晚在异起看同步追两集{m}，你们寒假都怎么熬的',
        moviePool: 'binge',
      },
      {
        cover: '放假回家第一天，已经开始想在学校粘一起的日子了',
        body: '在学校每天下课就能见面，一放寒假突然隔着几百公里真的好不习惯😭\n昨晚和男朋友约好每晚九点在异起看开房同步追剧，各自窝在家里的被窝里连着麦吐槽，总算没那么想哭了。',
      },
      {
        cover: '期末考完各自回家了，求推适合寒假连麦追的剧',
        body: '寒假要异地一个多月，打算在异起看跟对象从头刷部下饭剧，有推荐吗',
      },
      {
        cover: '寒假异地一个多月，怎么保持不冷场啊',
        body: '我们俩现在晚上在异起看刷完{m}还不困就下两盘五子棋，比干发微信有意思多了',
        moviePool: 'general',
      },
      {
        cover: '回家以后和男朋友每天就剩吃了吗在干嘛',
        body: '实在聊不动了，昨晚干脆进异起看房间一起重温老片，你们放假回家一般跟对象干嘛？',
      },
      {
        cover: '寒假在家不敢大声打电话，只能拉男朋友连麦看剧',
        body: '在家爸妈在客厅，开语音干聊好尴尬，改在异起看同步看{m}偶尔小声说两句或者发弹幕吐槽，居然意外顺手',
        moviePool: 'binge',
      },
    ],
  },
  {
    id: 'movie-drought',
    label: '片荒求片',
    tagPool: ['#电影推荐', '#片荒求推荐', '#高分电影', '#周末看什么'],
    posts: [
      {
        cover: '片荒救急！适合和男朋友连麦看的电影有推荐吗',
        body: '刚在异起看跟男朋友看完{m}，现在彻底没存货了，悬疑或者喜剧都行求推',
        moviePool: 'general',
      },
      {
        cover: '周末想和异地对象看电影，挑半小时选不出来',
        body: '每次进异起看房间只要十秒，最费时间的永远是挑片子😂 求几部全程不冷场的',
      },
      {
        cover: '把双人片单全刷空了，求适合两个人边看边聊的片',
        body: '平时刷到想看的电影都会顺手存进异起看的共享片单里，结果这几周周末一口气全勾完了！\n前两天刚刷完{m}后劲好大，求大家再塞几部适合情侣连麦看的电影，别太虐就行。',
        moviePool: 'general',
      },
      {
        cover: '连续挑了两部无聊片看到双双犯困，真心求救',
        body: '今晚还想跟对象在异起看连麦看场电影，有没有节奏快一点、看完能聊半天的片子？',
      },
      {
        cover: '有没有适合晚上窝被窝一起看的高分老片',
        body: '刚在异起看二刷完{m}，老片真耐看，大家跟男朋友一起看过最喜欢的是哪部呀',
        moviePool: 'general',
      },
      {
        cover: '和男朋友同步追剧陷入片荒，求推下饭剧',
        body: '刚把{m}在异起看追完，空虚了，求部轻松好笑适合边吃夜宵边看的剧',
        moviePool: 'binge',
      },
      {
        cover: '求几部看完会很想抱抱对象的温柔电影',
        body: '周末晚上准备在异起看跟异地男朋友一起看场治愈点的片，平时悬疑看得太多想换换口味',
      },
    ],
  },
  {
    id: 'horror-courage',
    label: '连麦壮胆',
    tagPool: ['#悬疑电影', '#恐怖片推荐', '#高分悬疑', '#情侣日常'],
    posts: [
      {
        cover: '一个人不敢看恐怖片，拉男朋友开麦看居然变喜剧了',
        body: '昨晚在异起看拉男朋友一起刷{m}，俩人在麦里一惊一乍互相吓，居然一点没觉得怕',
        moviePool: 'thriller',
      },
      {
        cover: '求推几部适合两个人连麦壮胆看的悬疑恐怖片',
        body: '又菜又爱看，刚跟男票在异起看开着麦刷完{m}，高能镜头全靠对面提前报点，还有类似的吗',
        moviePool: 'thriller',
      },
      {
        cover: '胆子小但晚上总手痒想看惊悚片，拉男朋友太管用了',
        body: '平时一个人连封面都不敢点开，昨晚窝宿舍被窝里拉男朋友进异起看同步刷{m}。\n他胆子大全程帮我盯着高能预警，吓到的时候在房间点一下抱抱还挺好笑的，完全没半夜睡不着！',
        moviePool: 'thriller',
      },
      {
        cover: '适合边看边猜凶手的高分悬疑片求推',
        body: '昨晚在异起看跟对象刷{m}，两个人一路疯狂乱猜结果全猜错，太好玩了，求下一部',
        moviePool: 'thriller',
      },
      {
        cover: '不敢一个人刷恐怖片，连麦找人陪着看真香',
        body: '刚拉男朋友在异起看壮胆刷完{m}，一个人死活不敢点开，有他在麦里说话踏实多了',
        moviePool: 'thriller',
      },
      {
        cover: '有没有有点吓人但别太血腥的悬疑片啊',
        body: '今晚想拉男朋友进异起看一起看部刺激点的，只要别吓到半夜不敢去厕所就行',
      },
      {
        cover: '胆子小女生拉对象看恐怖片，全程捂眼靠他解说',
        body: '在异起看连麦看{m}，一到黑屏我就疯狂按暂停让他先看，笑死，还有啥刺激又不至于做噩梦的片？',
        moviePool: 'thriller',
      },
    ],
  },
  {
    id: 'watch-style-debate',
    label: '观影站队',
    tagPool: ['#情侣相处', '#观影习惯', '#情侣日常', '#情感讨论'],
    posts: [
      {
        cover: '跟男朋友一起看电影，能接受一直暂停吐槽吗',
        body: '我是看到离谱剧情必须停下来骂十句的人，昨晚在异起看刷剧硬是把两小时看成三小时，你们能忍吗',
      },
      {
        cover: '看剧嘴停不下来，男朋友只想安静看完怎么办',
        body: '刚在异起看一起看{m}，我一开口他就说先别剧透，最后妥协成先发弹幕忍完再聊',
        moviePool: 'general',
      },
      {
        cover: '你们跟对象看电影是吐槽派还是安静派啊',
        body: '我俩在异起看连麦看片快成说相声的了，全程嘴没停过。安静沉浸看是不是才正常？',
      },
      {
        cover: '女生看剧是不是都很爱随时暂停问“他为啥这样”',
        body: '昨晚用异起看同步看{m}，我平均五分钟按一次暂停跟男朋友讨论剧情。\n幸好我点暂停他那边也会立刻跟着停住，不用聊完再重新对进度，不然每次我还没说完他那边都演下一幕了哈哈。',
        moviePool: 'general',
      },
      {
        cover: '异地连麦看电影，居然因为爱吐槽笑到停不下来',
        body: '一个人看剧挺闷的，拉对象在异起看一起刷{m}，吐槽比正片还好笑',
        moviePool: 'binge',
      },
      {
        cover: '两个人看片节奏完全不一样怎么磨合',
        body: '我想边看边聊，男朋友想一口气看完再复盘。昨晚在异起看里折中了一下，喜剧随便聊悬疑闭嘴看',
      },
      {
        cover: '看电影忍不住疯狂发弹幕，男朋友说我戏比主角多',
        body: '在异起看连麦刷老剧，怕打断他我就狂飘弹幕吐槽，结果他看我的弹幕比看剧还认真哈哈',
      },
    ],
  },
  {
    id: 'no-more-321',
    label: '告别321',
    tagPool: ['#异地一起看电影', '#异地恋', '#追剧日常', '#异地恋日常'],
    posts: [
      {
        cover: '异地追剧终于不用语音喊 321 点播放了',
        body: '以前每次开场都得喊三二一，还老差两秒。这周换了异起看一起追剧，终于不当人形对表器了',
      },
      {
        cover: '以前隔空看剧拿个外卖进度条全乱，太崩溃了',
        body: '每次取完快递都得问你演到几分几秒了，昨晚用异起看刷{m}省心好多',
        moviePool: 'binge',
      },
      {
        cover: '谁懂异地看剧老被对面提前笑出声剧透的痛',
        body: '以前跟男朋友各自播同一部剧，网一卡进度就错位，他那边已经笑出声我这还没演到。\n最近换到异起看同步进度条，谁暂停两边一起停，笑点总算在同一秒了，体验舒服太多。',
      },
      {
        cover: '你们以前异地看电影是不是也天天倒数 321',
        body: '喊了大半年终于放弃嘴对表了，现在直接开异起看进同一个房，懒人福音',
      },
      {
        cover: '和男朋友同步看剧不用来回对秒数太爽了',
        body: '刚在异起看连麦刷完两集{m}，中途暂停倒杯水回来直接接着播，舒服',
        moviePool: 'binge',
      },
      {
        cover: '每次喊 321 点播放都能差三秒，异地太难了',
        body: '后来干脆换异起看一起看，不用一直问你进度条在哪了。大家平时都怎么对齐进度的？',
      },
      {
        cover: '异地看电影中途去拿奶茶，回来居然不用重新对表',
        body: '以前拿个外卖回来进度差五分钟直接不想看了，在异起看里谁点暂停对面秒停，追剧顺畅太多',
      },
    ],
  },
  {
    id: 'screen-share-pain',
    label: '吐槽共享屏幕',
    tagPool: ['#异地一起看电影', '#异地恋', '#同步看剧', '#异地恋日常'],
    posts: [
      {
        cover: '共享屏幕看电影糊成马赛克，大家都怎么看呀',
        body: '开会议共享看暗场直接糊成黑块，这周换了异起看清楚太多，你们平时还用共享屏幕吗',
      },
      {
        cover: '和男朋友共享屏幕看剧老黑屏还发烫，彻底放弃了',
        body: '手机烫得像暖手宝还动不动纯黑屏，昨晚改用异起看刷完一场电影，总算不折腾了',
      },
      {
        cover: '共享屏幕声音老慢半拍，吐槽一句等三秒',
        body: '被延迟和回音劝退好几次，后来换成异起看连麦一起看，起码说话不用等半天',
      },
      {
        cover: '被会议共享屏幕黑屏劝退无数次，终于找到顺手办法',
        body: '以前跟男朋友异地看片一直开会议投屏，不是版权限制直接纯黑屏，就是暗场糊成一团还贼费电。\n后来换了异起看，各自播原画只同步进度条，昨晚重温{m}画面清清楚楚，彻底告别共享屏幕了。',
        moviePool: 'general',
      },
      {
        cover: '异地看暗场电影开共享屏幕直接一团黑',
        body: '昨晚想重温{m}，共享屏幕根本看不清人脸，切到异起看总算能看清了',
        moviePool: 'general',
      },
      {
        cover: '共享屏幕看俩小时手机电掉一半还糊',
        body: '真不想再开会议看电影了，这几天换异起看同步追剧省电也清楚多了',
      },
      {
        cover: '异地一起看电影怎么避免黑屏卡顿呀',
        body: '折腾一圈现在稳定在异起看里连麦同步看剧了，你们平时还有遇到过啥坑吗',
      },
    ],
  },
  {
    id: 'cross-device-rant',
    label: '跨设备看剧',
    tagPool: ['#异地恋', '#异地一起看电影', '#苹果安卓', '#追剧日常'],
    posts: [
      {
        cover: '我用 iPad 躺床上他开电脑大屏，异地怎么一起看',
        body: '我就喜欢洗完澡窝被窝捧平板，男朋友死活只爱坐桌前开电脑。最近在异起看俩人总算能进同一个房间各用各的看剧了',
      },
      {
        cover: '一个苹果一个安卓，异地想同步看剧太难找了',
        body: '试了好几个都不互通，这周换异起看俩人总算进同一个房间了。苹果配安卓的平时都用啥？',
      },
      {
        cover: '我就想躺被窝刷手机，男朋友非要坐书桌开电脑',
        body: '以前为了同步看片总得互相迁就设备，脖子都看酸了。\n现在改在异起看里连麦看剧，我在被窝用手机、他在电脑开大屏，苹果安卓和电脑都能互通，不用再为设备吵架了哈哈。',
      },
      {
        cover: 'iPad 配安卓手机怎么一起同步追剧呀',
        body: '我用平板男朋友用安卓，昨晚在异起看试着一起看了两集{m}还挺顺，大家都是啥设备混搭？',
        moviePool: 'binge',
      },
      {
        cover: '电脑党和被窝手机党终于不用互相迁就了',
        body: '刚用异起看实现他电脑大屏、我躺床刷手机一起看片，各爽各的哈哈',
      },
      {
        cover: '你们异地看电影都用手机还是电脑平板啊',
        body: '我习惯窝床上拿平板，对象爱开电脑，现在都在异起看同步放，不用凑同一种设备省心很多',
      },
      {
        cover: '苹果配安卓异地恋，连一起看部电影都费劲',
        body: '找了好久才发现异起看两边都能用，昨晚终于顺顺当当同步刷完一部片，太不容易了',
      },
    ],
  },
  {
    id: 'bestie-watch-buddy',
    label: '闺蜜追剧',
    tagPool: ['#追剧搭子', '#闺蜜日常', '#下饭剧', '#一起追剧'],
    posts: [
      {
        cover: '毕业后和闺蜜异地了，怎么一起追下饭剧呀',
        body: '以前在宿舍天天窝一起边吃外卖边看剧，昨晚拉闺蜜在异起看连麦刷{m}，一秒回到大学',
        moviePool: 'binge',
      },
      {
        cover: '和异地前室友每周连麦看两集剧成固定节目了',
        body: '毕业各回各家好孤单，现在周末就约在异起看里同步刷老剧吐槽，比刷短视频解压多了',
      },
      {
        cover: '求推一部适合和闺蜜连麦吐槽的下饭神剧',
        body: '刚跟闺蜜在异起看把{m}二刷完，俩人一边敷面膜一边在麦里笑到半夜，急求下一部接档',
        moviePool: 'binge',
      },
      {
        cover: '和异地好朋友隔空追剧，比一个人宅家快乐一百倍',
        body: '周末不想出门社交，下午各自点杯奶茶、在异起看开个房连麦重温{m}。\n看到离谱角色一起疯狂发弹幕骂街，哪怕不在同一个城市也像窝在一张床上追剧一样。',
        moviePool: 'binge',
      },
      {
        cover: '以前在宿舍一起追剧，现在只能隔空连麦了',
        body: '放假各回各家一个人吃饭好无聊，昨晚拉室友在异起看同步看了两集下饭剧',
      },
      {
        cover: '大家和异地闺蜜周末线上都干嘛呀',
        body: '除了逛淘宝互相参谋，我跟闺蜜最近都在异起看里连麦追剧，边吃零食边吐槽太爽了',
      },
      {
        cover: '有个同频的追剧搭子真的太治愈了',
        body: '刚跟搭子在异起看同步刷完{m}，终于不用一直问你看到哪一秒了，笑点完全同步',
        moviePool: 'binge',
      },
    ],
  },
  {
    id: 'couple-ritual',
    label: '恋爱小仪式',
    tagPool: ['#异地恋仪式感', '#异地恋日常', '#情侣日常', '#睡前仪式感'],
    posts: [
      {
        cover: '异地恋怎么把普通晚上过出一点仪式感呀',
        body: '不想每天打视频只剩吃了吗在干嘛，最近和男朋友建了个共享片单，每周在异起看里同步勾掉一部电影，看着相伴天数一点点涨，莫名觉得很踏实。',
      },
      {
        cover: '和异地男朋友攒了个双人观影片单，好有成就感',
        body: '以前刷到想一起看的电影转聊天框里过两天就忘，现在全存在异起看双人片单里，昨晚刚把{m}勾掉，每看完一部都像完成一次小约会。',
        moviePool: 'general',
      },
      {
        cover: '异地睡前不想干聊，一起放部老片当背景音好安心',
        body: '各自洗完澡戴耳机进异起看房间放部轻松的片，不说话听着对面偶尔笑一声就很治愈',
      },
      {
        cover: '异地久了打视频不知道聊啥，晚上一般干嘛呀',
        body: '接通电话又没话题、挂了又舍不得，最近晚上改在异起看同步放部老片，不用硬聊舒服多了',
      },
      {
        cover: '原来女生在异地恋里，真的会被很小的细节戳到',
        body: '昨晚累到不想说话，男朋友也没硬找话题，拉我进异起看安静放了半小时{m}，中途还隔着屏幕点了下抱抱。\n哪怕见不到面，知道有人在另一头陪着自己就很安心。',
        moviePool: 'general',
      },
      {
        cover: '晚上各自点份同款夜宵连麦看剧，也算线上约会了',
        body: '刚跟男朋友各自点了一模一样的烤冷面，在异起看连着麦一边嗦粉一边追剧，感觉比干发消息甜太多',
      },
      {
        cover: '异地恋睡前有什么不费脑的陪伴方式吗',
        body: '目前最顺手的就是在异起看同步放半集下饭剧，困了直接互道晚安，你们晚上都干嘛？',
      },
    ],
  },
  {
    id: 'newyear-online-date',
    label: '跨年线上约会',
    tagPool: ['#异地跨年', '#异地恋', '#线上约会', '#跨年怎么过'],
    posts: [
      {
        cover: '异地恋跨年见不到面，当晚准备怎么过呀',
        body: '打算各自点同款外卖，晚上在异起看连麦看跨年晚会，零点一起放个线上烟花，大家还有啥点子？',
      },
      {
        cover: '今年跨年又见不到面，想把最后一分钟留给烟花',
        body: '不想跨年夜只是匆匆说句新年快乐就睡了。\n和男朋友约好先在异起看连麦看部两个人都看过的老电影，聊着天错过半集也没关系，23:59 切到房间里一人点半边屏幕放烟花，希望明年能牵着手看真的。',
      },
      {
        cover: '今年跨年又异地了，一起看晚会还是看电影呀',
        body: '准备在异起看跟男朋友先刷部老电影再等零点倒数，你们跨年片单定好了吗',
      },
      {
        cover: '周末见不到面，异地线上约会还有啥好玩点子',
        body: '昨晚各自点份夜宵在异起看连麦看片，看完玩两局里面的双人小游戏，也算认真约会一次了',
      },
      {
        cover: '除了连麦看电影，异地情侣线上还玩啥小游戏呀',
        body: '刚跟男朋友在异起看刷完片顺手玩了两局默契挑战和五子棋，输的人下次见面请喝奶茶哈哈',
      },
      {
        cover: '求推一部适合跨年夜和男朋友一起看的温暖电影',
        body: '今年见不到面，想提前选好片子当晚在异起看连麦同步看，看完刚好零点一起放烟花',
      },
      {
        cover: '异地跨年点同款夜宵加连麦看剧，也算仪式感吧',
        body: '提前在异起看试了下房间里一起放烟花，虽然隔着屏幕但零点能同步点满屏烟花还挺暖的',
      },
    ],
  },
];

export function buildXhsNoteCopy(
  template: XhsSceneTemplate,
  explicitMovie: string,
  variantSeed: number,
): GeneratedXhsNote {
  const post = pickByHash(template.posts, variantSeed, 1);
  const needsMovie = post.body.includes('{m}');
  const usedMovie = needsMovie ? resolveMovieToken(post.moviePool, explicitMovie, variantSeed) : '';
  const bodyCore = needsMovie ? post.body.replace(/\{m\}/g, usedMovie) : post.body;
  const tags = pickNaturalTags(template.tagPool, variantSeed);
  const body = tags ? `${bodyCore}\n${tags}` : bodyCore;
  return {
    sceneId: template.id,
    sceneLabel: template.label,
    coverText: post.cover,
    body,
    usedMovie,
  };
}
