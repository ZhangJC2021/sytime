import Foundation

/// Heterogeneous API envelopes retain null and numeric types across native forms.
enum JSONValue: Codable, Equatable, Hashable, Sendable, Identifiable {
  case object([String: JSONValue])
  case array([JSONValue])
  case string(String)
  case number(Double)
  case bool(Bool)
  case null

  init(from decoder: Decoder) throws {
    let c = try decoder.singleValueContainer()
    if c.decodeNil() {
      self = .null
    } else if let v = try? c.decode(Bool.self) {
      self = .bool(v)
    } else if let v = try? c.decode(Double.self) {
      self = .number(v)
    } else if let v = try? c.decode(String.self) {
      self = .string(v)
    } else if let v = try? c.decode([JSONValue].self) {
      self = .array(v)
    } else {
      self = .object(try c.decode([String: JSONValue].self))
    }
  }
  func encode(to encoder: Encoder) throws {
    var c = encoder.singleValueContainer()
    switch self {
    case .object(let v): try c.encode(v)
    case .array(let v): try c.encode(v)
    case .string(let v): try c.encode(v)
    case .number(let v): try c.encode(v)
    case .bool(let v): try c.encode(v)
    case .null: try c.encodeNil()
    }
  }
  subscript(_ key: String) -> JSONValue {
    if case .object(let v) = self { return v[key] ?? .null }
    return .null
  }
  var string: String {
    switch self {
    case .string(let v): return v
    case .number(let v): return v == v.rounded() ? String(format: "%.0f", v) : String(v)
    case .bool(let v): return v ? "1" : "0"
    default: return ""
    }
  }
  var double: Double? {
    if case .number(let v) = self { return v }
    return Double(string)
  }
  var int: Int { Int(double ?? 0) }
  var flag: Bool {
    if case .bool(let v) = self { return v }
    return int != 0
  }
  var isNull: Bool { self == .null }
  var array: [JSONValue] {
    if case .array(let v) = self { return v }
    return []
  }
  var object: [String: JSONValue] {
    if case .object(let v) = self { return v }
    return [:]
  }
  var id: String {
    self["id"].string.isEmpty
      ? (self["record_key"].string.isEmpty ? string : self["record_key"].string) : self["id"].string
  }
  func text(_ key: String, _ fallback: String = "") -> String {
    let s = self[key].string
    return s.isEmpty ? fallback : s
  }
  static func strings(_ values: [String: String]) -> JSONValue {
    .object(values.mapValues { .string($0) })
  }
}

enum SytimeDate {
  static let timeZone = TimeZone(identifier: "Asia/Shanghai")!
  static var calendar: Calendar {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = timeZone
    return c
  }
  static func day(_ date: Date = Date()) -> String {
    let f = DateFormatter()
    f.calendar = calendar
    f.timeZone = timeZone
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: date)
  }
  static func shifted(_ day: String, by days: Int) -> String {
    let f = DateFormatter()
    f.calendar = calendar
    f.timeZone = timeZone
    f.dateFormat = "yyyy-MM-dd"
    guard let date = f.date(from: day),
      let next = calendar.date(byAdding: .day, value: days, to: date)
    else { return day }
    return self.day(next)
  }
  static func display(_ value: JSONValue) -> String {
    let date: Date?
    if let n = value.double {
      date = Date(timeIntervalSince1970: n > 10_000_000_000 ? n / 1000 : n)
    } else {
      let iso = ISO8601DateFormatter()
      date =
        iso.date(from: value.string)
        ?? {
          let f = DateFormatter()
          f.timeZone = timeZone
          f.dateFormat = "yyyy-MM-dd HH:mm:ss"
          return f.date(from: value.string)
        }()
    }
    guard let date else { return value.string }
    let f = DateFormatter()
    f.locale = Locale(identifier: "zh_CN")
    f.timeZone = timeZone
    f.dateFormat = "yyyy年M月d日 HH:mm"
    return f.string(from: date)
  }
}

func money(_ value: JSONValue) -> String {
  guard let price = value.double else { return "价格未注明" }
  return price == 0
    ? "免费" : price.formatted(.currency(code: "CNY").locale(Locale(identifier: "zh_CN")))
}

let roleNames = [
  "guest": "访客", "user": "普通用户", "student": "学生", "teacher": "教师", "admin": "管理员",
  "operator": "运营者",
]
let kindNames = [
  "wiki_create": "Wiki 新建", "wiki_edit": "Wiki 修改", "nickname": "昵称变更",
  "signature": "签名变更", "username": "拾光号", "avatar": "头像变更", "appeal": "封禁申诉",
  "dish_review": "菜品评价", "shop_review": "店铺评价", "shop": "店铺推荐",
]
func userPrimaryName(_ user: JSONValue, fallback: String = "同学") -> String {
  let realName = user["real_name"].string.trimmingCharacters(in: .whitespacesAndNewlines)
  let username = user["username"].string.trimmingCharacters(in: .whitespacesAndNewlines)
  let nickname = user["nickname"].string.trimmingCharacters(in: .whitespacesAndNewlines)
  let uid = user["id"].int > 0 ? user["id"].int : user["user_id"].int
  if user["auth_source"].string == "sso" || !realName.isEmpty {
    if !realName.isEmpty { return realName }
    if !nickname.isEmpty { return nickname }
    if !username.isEmpty { return username }
    return uid > 0 ? "UID \(uid)" : fallback
  }
  if !username.isEmpty { return username }
  if !nickname.isEmpty { return nickname }
  return uid > 0 ? "UID \(uid)" : fallback
}
func userSecondaryNickname(_ user: JSONValue) -> String {
  let nick = user["nickname"].string.trimmingCharacters(in: .whitespacesAndNewlines)
  if nick.isEmpty { return "" }
  return nick == userPrimaryName(user) ? "" : nick
}
func userHandleLabel(_ user: JSONValue) -> String {
  let handle = user["username"].string.trimmingCharacters(in: .whitespacesAndNewlines)
  if !handle.isEmpty { return "@\(handle)" }
  let uid = user["id"].int > 0 ? user["id"].int : user["user_id"].int
  return uid > 0 ? "UID \(uid)" : ""
}
func normalizeDefaultPage(_ raw: String) -> String {
  switch raw.trimmingCharacters(in: .whitespacesAndNewlines) {
  case "/map", "map", "map.html": return "/map"
  case "/recipe", "recipe", "recipe.html": return "/recipe"
  default: return "/"
  }
}
let statusNames = [
  "pending": "待审核", "approved": "已通过", "rejected": "未通过", "withdrawn": "已撤回", "resolved": "已回复",
  "active": "正常", "banned": "已封禁",
]
let mealNames = ["morning": "早餐", "noon": "午餐", "evening": "晚餐", "night": "夜宵", "break": "课间加餐"]
let mealOrder = ["morning", "noon", "evening", "night", "break"]
let shopSorts = [
  "campus": "距离", "likes": "点赞数", "reviews": "评价数", "rating": "评分",
  "walk": "步行时间", "az": "拼音排序", "metro": "距地铁最近", "new": "最新收录",
]

enum ShopSorting {
  static let methods = ["campus", "likes", "reviews", "rating", "walk", "az", "metro", "new"]
  static func hasOrder(_ sort: String) -> Bool {
    ["campus", "likes", "reviews", "rating", "walk"].contains(sort)
  }
  static func defaultOrder(_ sort: String) -> String {
    ["likes", "reviews", "rating", "new"].contains(sort) ? "desc" : "asc"
  }
  static func normalized(_ method: String, order: String = "") -> (sort: String, order: String) {
    let sort = ["north", "east"].contains(method) ? "campus" : method
    guard methods.contains(sort) else { return ("campus", "asc") }
    return (sort, hasOrder(sort) && ["asc", "desc"].contains(order) ? order : defaultOrder(sort))
  }
}
