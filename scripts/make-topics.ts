// Writes topics.ts: the topics a new collection can start from. Each is a
// scene (words used together in one situation), not a category list:
// words learned together that differ in meaning interfere less than a list
// of near neighbours (all fruits, all colours). Card text comes from the
// built-in dictionary, as for starters; a word not in it stops the build.
// Run: bun scripts/make-topics.ts
import entries from "chinese-lexicon/dictionary"
import { getStatistics } from "chinese-lexicon/statistics"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { isMinorMeaning } from "../meanings.ts"

type Topic = { id: string; title: string; scene: string; keywords: string[]; words: string[] }
const TOPICS: Topic[] = [
    {
        id: "cafe", title: "At a café", scene: "Ordering a drink and a snack",
        keywords: ["cafe", "café", "coffee", "drink", "drinks", "tea"],
        words: ["咖啡", "茶", "牛奶", "糖", "杯子", "热", "冰", "喝", "甜", "苦", "蛋糕", "面包", "打包", "服务员", "菜单", "位子", "坐", "等#wait"],
    },
    {
        id: "restaurant", title: "Eating out", scene: "Ordering a meal and paying",
        keywords: ["restaurant", "food", "eat", "eating", "dinner", "lunch", "meal", "menu"],
        words: ["饭店", "餐厅", "点菜", "米饭", "面条", "饺子", "鸡肉", "牛肉", "鱼", "蔬菜", "汤@soup", "辣", "好吃", "筷子", "碗", "买单", "饿", "饱"],
    },
    {
        id: "market", title: "At the market", scene: "Buying fruit and asking prices",
        keywords: ["market", "shopping", "grocery", "groceries", "buy", "fruit", "price"],
        words: ["市场", "超市", "买", "卖", "多少@how many", "便宜@cheap", "贵", "斤", "块#money", "钱", "水果", "苹果", "香蕉", "西瓜", "鸡蛋", "新鲜", "袋子", "一共"],
    },
    {
        id: "city", title: "Getting around town", scene: "Subway, taxis and asking the way",
        keywords: ["transport", "travel", "city", "subway", "metro", "taxi", "bus", "directions", "way"],
        words: ["地铁", "公交车", "出租车", "车站", "票", "上车", "下车", "换", "左边", "右边", "前面", "往", "走", "路口", "红绿灯", "远", "近", "地图", "迷路"],
    },
    {
        id: "airport", title: "At the airport", scene: "Check-in, security and your flight",
        keywords: ["airport", "flight", "flying", "travel", "trip", "plane"],
        words: ["机场", "飞机", "护照", "签证", "登机牌", "行李", "箱子", "起飞", "航班", "晚点", "出口", "安检", "海关", "到达", "出发", "座位"],
    },
    {
        id: "hotel", title: "Checking into a hotel", scene: "Your booking, your room and the front desk",
        keywords: ["hotel", "room", "booking", "stay", "travel", "trip", "holiday", "vacation"],
        words: ["酒店#hotel", "宾馆", "房间", "预订", "退房", "钥匙", "前台#reception", "单人间", "双人间", "早饭", "电梯", "楼", "层", "空调", "热水", "毛巾"],
    },
    {
        id: "doctor", title: "At the doctor", scene: "Saying what hurts and getting medicine",
        keywords: ["doctor", "health", "sick", "hospital", "medicine", "ill", "pharmacy"],
        words: ["医院", "医生", "护士", "生病", "疼", "头疼", "发烧", "感冒", "咳嗽", "药@medicine", "药店", "打针", "挂号", "检查", "休息", "舒服", "身体"],
    },
    {
        id: "family", title: "Family dinner", scene: "Meeting the family around the table",
        keywords: ["family", "home", "relatives", "parents", "dinner"],
        words: ["家@home", "爸爸", "妈妈", "哥哥", "姐姐", "弟弟", "妹妹", "爷爷", "奶奶", "孩子", "做饭", "吃饭", "一起", "聊天", "干杯", "欢迎", "回家"],
    },
    {
        id: "weather", title: "Weather and seasons", scene: "Small talk about the day outside",
        keywords: ["weather", "season", "seasons", "rain", "climate", "small talk"],
        words: ["天气", "晴", "阴", "下雨", "下雪", "刮风", "冷", "热", "暖和", "凉快", "春天", "夏天", "秋天", "冬天", "温度", "雨伞", "太阳"],
    },
    {
        id: "clothes", title: "Shopping for clothes", scene: "Trying things on and finding your size",
        keywords: ["clothes", "clothing", "shopping", "fashion", "shoes", "size"],
        words: ["衣服", "裤子", "裙子", "鞋", "帽子", "号@number", "颜色", "红色", "蓝色", "黑色", "白色", "试", "合适", "漂亮", "打折", "大", "小"],
    },
    {
        id: "office", title: "At the office", scene: "Meetings, email and colleagues",
        keywords: ["work", "office", "job", "business", "meeting", "colleagues"],
        words: ["公司", "办公室", "上班", "下班", "开会", "老板", "同事", "工作", "电脑", "打印", "文件", "邮件", "忙", "加班", "请假"],
    },
    {
        id: "class", title: "In class", scene: "Lessons, homework and tests",
        keywords: ["school", "class", "classroom", "study", "studying", "lesson", "university", "student"],
        words: ["学校", "老师", "学生", "上课", "下课", "作业", "考试", "问题", "回答", "书", "本子", "笔", "写", "读@read", "听@listen", "懂", "复习"],
    },
    {
        id: "plans", title: "Making plans with friends", scene: "Finding a time and a place to meet",
        keywords: ["friends", "plans", "weekend", "meet", "meeting up", "going out", "social"],
        words: ["朋友", "周末", "有空", "见面", "约@appointment", "一起", "电影", "几点", "什么时候", "哪儿", "可以", "迟到", "等#wait", "玩"],
    },
    {
        id: "phone", title: "Phone and internet", scene: "Calls, messages and getting online",
        keywords: ["phone", "internet", "online", "message", "messages", "app", "wifi", "tech"],
        words: ["手机", "电话", "打电话", "号码", "短信", "微信", "上网", "密码", "充电", "没电", "信号", "照片", "发"],
    },
    {
        id: "routine", title: "A day at home", scene: "From getting up to going to bed",
        keywords: ["home", "daily", "routine", "day", "morning", "evening", "life"],
        words: ["起床", "刷牙", "洗脸", "洗澡", "早饭", "午饭", "晚饭", "睡觉", "回家", "休息", "做饭", "打扫", "洗衣机"],
    },
    {
        id: "sports", title: "Sports and exercise", scene: "Playing, training and the score",
        keywords: ["sport", "sports", "exercise", "fitness", "gym", "football", "running"],
        words: ["运动", "跑步", "游泳", "打球", "篮球", "足球", "健身房", "锻炼", "比赛", "赢", "输", "累@tired", "队"],
    },
    {
        id: "feelings", title: "How you feel", scene: "Saying how your day is going",
        keywords: ["feelings", "emotions", "mood", "feel"],
        words: ["高兴", "开心", "难过", "生气", "害怕", "担心", "累@tired", "无聊", "紧张", "喜欢", "想", "放心", "失望"],
    },
    {
        id: "home", title: "At home", scene: "The rooms, the furniture and the chores",
        keywords: ["home", "house", "apartment", "flat", "room", "furniture", "chores"],
        words: ["家", "房间", "厨房", "客厅", "卧室", "床", "桌子", "椅子", "门", "窗户", "沙发", "打扫", "衣服", "冰箱", "灯", "钥匙"],
    },
    {
        id: "kitchen", title: "Cooking", scene: "Making a meal in the kitchen",
        keywords: ["cooking", "cook", "kitchen", "recipe", "chef"],
        words: ["做饭", "锅", "刀", "盐", "油", "鸡蛋", "西红柿", "切", "炒", "煮", "洗", "盘子", "香", "咸", "酸"],
    },
    {
        id: "party", title: "A birthday party", scene: "Gifts, cake and good wishes",
        keywords: ["birthday", "party", "celebration", "gift", "present"],
        words: ["生日", "快乐", "礼物", "蛋糕", "唱歌", "跳舞", "朋友", "邀请", "祝", "送", "照片", "岁", "聚会", "热闹"],
    },
    {
        id: "sightseeing", title: "Sightseeing", scene: "Tickets, photos and the sights",
        keywords: ["travel", "trip", "sightseeing", "tourist", "holiday", "vacation", "museum"],
        words: ["旅游", "参观", "博物馆", "公园", "门票", "地图", "拍照", "导游", "风景", "有名", "历史", "排队", "纪念品", "附近"],
    },
    {
        id: "bank", title: "Money and the bank", scene: "Paying, changing money and your card",
        keywords: ["bank", "money", "pay", "payment", "cash", "card", "exchange"],
        words: ["银行", "钱", "现金", "信用卡", "换钱", "付钱", "密码", "取钱", "存钱", "账户", "零钱", "美元", "人民币", "手续费"],
    },
    {
        id: "nature", title: "Out in nature", scene: "Mountains, rivers and a walk outside",
        keywords: ["nature", "outdoors", "hiking", "hike", "mountain", "park", "walk"],
        words: ["山", "河", "湖", "海", "树", "花", "草", "鸟", "爬山", "散步", "空气", "安静", "美", "太阳"],
    },
    {
        id: "animals", title: "Pets and animals", scene: "Your pet and the animals at the zoo",
        keywords: ["animals", "animal", "pets", "pet", "zoo", "dog", "cat"],
        words: ["动物", "狗", "猫", "鱼", "鸟", "马", "牛", "羊", "猪", "熊猫", "老虎", "动物园", "可爱", "喂"],
    },
    {
        id: "hobbies", title: "Free time", scene: "Hobbies, films and what you like to do",
        keywords: ["hobbies", "hobby", "free time", "leisure", "music", "film", "movie", "reading"],
        words: ["爱好", "电影", "音乐", "看书", "画", "唱歌", "钢琴", "游戏", "听", "周末", "有意思", "兴趣", "经常", "一起"],
    },
]

// A word, or a word with a hint where its characters have several entries:
//   号@number  the entry with a meaning containing "number" (hào, not háo)
//   等#wait    also: the card shows only the meanings with "wait"
// Without a hint: the common reading (as for starters): lowercase pinyin
// first (not a name), an entry with a real meaning before a note (a
// variant), then the lowest HSK level.
function pick(spec: string) {
    const [, simp, mark, hint] = spec.match(/^([^@#]+)(?:([@#])(.+))?$/)!
    const has = (e: any) => !hint || e.definitions.some((d: string) => d.toLowerCase().includes(hint.toLowerCase()))
    const found = (entries as any[])
        .filter((e) => e.simp === simp && has(e))
        .map((e) => ({ e, s: getStatistics(e) }))
        .sort(
            (a, b) =>
                Number(/^[A-Z]/.test(a.e.pinyin)) - Number(/^[A-Z]/.test(b.e.pinyin)) ||
                // An entry that is only a note (a variant, "see …") last.
                Number(isMinorMeaning(a.e.definitions[0] ?? "")) - Number(isMinorMeaning(b.e.definitions[0] ?? "")) ||
                (a.s?.hskLevel ?? 99) - (b.s?.hskLevel ?? 99),
        )[0]
    if (!found) return null
    const { e, s } = found
    if (mark === "#") {
        // Only the hinted meanings, saved the way the card editor saves a
        // choice of meanings (selectedDefs, "(...)" when some are left out).
        const selectedDefs = e.definitions.flatMap((d: string, i: number) => (d.toLowerCase().includes(hint!.toLowerCase()) ? [i] : []))
        const english = selectedDefs.map((i: number) => e.definitions[i]).join("; ") + (selectedDefs.length < e.definitions.length ? " (...)" : "")
        return { simp: e.simp, pinyin: e.pinyin, english, selectedDefs, ...(s?.hskLevel ? { hsk: s.hskLevel } : {}) }
    }
    // Same text the search stores when a word is added.
    let english = e.definitions.slice(0, 5).join("; ")
    if (e.definitions.length > 5) english += " (...)"
    return { simp: e.simp, pinyin: e.pinyin, english, ...(s?.hskLevel ? { hsk: s.hskLevel } : {}) }
}

const missing: string[] = []
const data = TOPICS.map(({ words, ...t }) => {
    const seen = new Set<string>()
    for (const w of words) {
        if (seen.has(w)) throw new Error(`${t.title}: ${w} twice`)
        seen.add(w)
    }
    const cards = words.map((w) => pick(w) ?? (missing.push(`${t.title}: ${w}`), null)).filter(Boolean)
    return { ...t, cards }
})
if (missing.length) {
    console.error("Not in the dictionary:\n  " + missing.join("\n  "))
    process.exit(1)
}
const file = `// Generated by scripts/make-topics.ts. Edit the topics there, not here.
export type TopicCard = { simp: string; pinyin: string; english: string; hsk?: number; selectedDefs?: number[] }
export type Topic = { id: string; title: string; scene: string; keywords: string[]; cards: TopicCard[] }
export const TOPICS: Topic[] = ${JSON.stringify(data, null, 4)}
`
await writeFile(join(import.meta.dir, "..", "topics.ts"), file)
// For review: each word's reading and the start of its meanings.
for (const t of data) console.log(`\n${t.title} (${t.cards.length})\n  ` + t.cards.map((c: any) => `${c.simp} ${c.pinyin.replace(/\u200b/g, "")}: ${c.english.slice(0, 28)}`).join("\n  "))
