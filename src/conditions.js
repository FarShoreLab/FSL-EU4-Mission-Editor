window.YKYConditions = function (entries, dict, province) {
  const unknown = '另有特殊条件，需在游戏内确认';
  const names = {
    ROOT: '我国', THIS: '当前对象', CAS: '卡斯蒂利亚', SPA: '西班牙', POR: '葡萄牙',
    ARA: '阿拉贡', NAP: '那不勒斯', PAP: '教宗国', GRA: '格拉纳达', KNI: '医院骑士团', MOR: '摩洛哥',
    catholic: '天主教', protestant: '新教', age_of_reformation: '宗教改革时代',
    new_world: '新大陆', palestine_area: '巴勒斯坦地区', maghreb_region: '马格里布地区',
    upper_andalucia_area: '上安达卢西亚地区', iberia_region: '伊比利亚地区', naples_area: '那不勒斯地区',
    estate_burghers: '市民阶层', estate_church: '教士阶层', infantes_of_aragon: '阿拉贡王子',
    church: '教堂', cathedral: '大教堂', 'de Trastámara': '特拉斯塔马拉'
  };
  const gold = value => '§Y' + value + '§!';
  const name = key => gold(names[key] || dict[key] || '游戏内指定对象');
  const provinceNames = {
    Roma: '罗马', Abruzzi: '阿布鲁齐', Napoli: '那不勒斯', Salento: '萨伦托', Calabria: '卡拉布里亚',
    Messina: '墨西拿', Palermo: '巴勒莫', Malta: '马耳他', Navarra: '纳瓦拉', Almería: '阿尔梅里亚',
    Granada: '格拉纳达', Gibraltar: '直布罗陀', Tangiers: '丹吉尔', Melilla: '梅利利亚', Oran: '奥兰',
    Mitidja: '米蒂贾', 'The Azores': '亚速尔群岛', Madeira: '马德拉', Ceuta: '休达',
    Bari: '巴里', Lucania: '卢卡尼亚', Dahra: '达赫拉', Syracuse: '锡拉库萨',
    Salerno: '萨莱诺', Cosenza: '科森扎', Capitanata: '卡皮塔纳塔', Málaga: '马拉加',
    Tétouan: '得土安', Salé: '塞拉', Molise: '莫利塞', Avellino: '阿韦利诺',
    Trapani: '特拉帕尼', Girgenti: '吉尔真蒂'
  };
  const prov = id => {
    const label = dict['PROV' + id] || province(id);
    return gold(label && label !== id ? provinceNames[label] || label : '编号 ' + id + ' 的省份');
  };
  const own = '由我国或我国的非朝贡附属国拥有';
  const compare = (value, op, scale = 1, suffix = '') => {
    const number = Number(value) * scale;
    const relation = { '>': '超过', '<': '低于', '<=': '不超过' }[op] || '至少';
    return Number.isFinite(number) ? relation + gold(number + suffix) : '达到游戏内要求';
  };
  const numbers = {
    treasury: '国库余额', navy_size: '舰船总数', num_of_heavy_ship: '重型战舰数量',
    num_of_light_ship: '轻型战舰数量', base_manpower: '基础人力', army_size: '陆军规模',
    stability: '稳定度', prestige: '威望', legitimacy: '正统性', development: '发展度'
  };
  const target = {
    tag: '国家为', religion: '信仰', is_religion_enabled: '已启用宗教', current_age: '当前时代为',
    hre_religion: '神圣罗马帝国的官方宗教为', region: '位于', continent: '位于', owned_by: '所属国家为',
    has_building: '建有', has_disaster: '正经历灾难', is_rival: '宿敌为', dynasty: '统治王朝为'
  };
  const switches = {
    is_city: '已建成城市', is_female: '统治者为女性', is_reformation_center: '是宗教改革中心',
    hre_leagues_enabled: '已启用神圣罗马帝国宗教联盟', is_in_league_war: '正在参加宗教联盟战争',
    hre_religion_locked: '神圣罗马帝国的官方宗教已锁定',
    cas_has_current_highest_fort: '建有当前可用最高等级的要塞',
    cas_owned_by_root_or_non_trib_subject: own
  };
  const scopes = {
    emperor: '神圣罗马帝国皇帝', any_country: '至少一个国家', any_subject_country: '至少一个附属国',
    any_province: '至少一个省份', all_province: '所有省份', capital_scope: '首都', ROOT: '我国'
  };
  const relations = {
    alliance_with: '已结盟', marriage_with: '已联姻', historical_friend_with: '是历史友邦'
  };
  const group = (items, separator) => items.join(separator);
  const requireAll = items => group(items, '，且');
  const children = node => Object.fromEntries(node.entries.map(entry => [entry.key, entry]));
  function renderList(nodes, merge = true) {
    const lines = [];
    const provinces = new Map();
    for (const node of nodes) {
      if (merge && /^\d+$/.test(node.key) && node.entries) {
        if (!provinces.has(node.key)) provinces.set(node.key, []);
        provinces.get(node.key).push(...node.entries);
      } else lines.push(render(node));
    }
    const grouped = new Map();
    for (const [id, conditions] of provinces) {
      const condition = requireAll(renderList(conditions));
      if (!grouped.has(condition)) grouped.set(condition, []);
      grouped.get(condition).push(prov(id));
    }
    for (const [condition, labels] of grouped) lines.push(labels.join('、') + '：' + condition);
    return [...new Set(lines.filter(Boolean))];
  }
  function render(node) {
    const { key, value, entries, op } = node;
    if (!entries) {
      if (numbers[key]) return numbers[key] + compare(value, op);
      if (target[key]) return target[key] + name(value);
      if (switches[key] && ['yes', 'no'].includes(value)) return value === 'yes' ? switches[key] : '未满足“' + switches[key] + '”';
      if (relations[key]) return '与' + name(value) + relations[key];
      if (key === 'junior_union_with') return '是' + name(value) + '的被联统国';
      if (key === 'exists') return name(value) + '存在';
      if (key === 'is_core') return '是' + name(value) + '的核心省份';
      if (key === 'province_id') return '是' + prov(value);
      if (key === 'army_size_percentage' || key === 'navy_size_percentage') {
        return (key.startsWith('army') ? '陆军' : '海军') + '规模达到上限的比例' + compare(value, op, 100, '%');
      }
      if (key === 'always') return value === 'yes' ? '无额外限制' : '此条件无法满足';
      if (key === 'has_country_flag' && value === 'ended_infantes_disaster_flag') return '已结束阿拉贡王子灾难';
      return unknown;
    }
    const fields = children(node);
    const get = field => fields[field]?.value;
    const limit = field => compare(get(field), fields[field]?.op);
    if (key === 'OR' || key === 'AND' || key === 'NOT') {
      const items = renderList(entries, key === 'AND');
      if (key === 'OR') return '满足任一项（' + group(items, '；或') + '）';
      if (key === 'NOT') return '不满足（' + group(items, '；或') + '）';
      return '同时满足（' + requireAll(items) + '）';
    }
    if (key === 'has_opinion' || key === 'trust') {
      return '对' + name(get('who')) + '的' + (key === 'trust' ? '信任度' : '好感度') + limit('value');
    }
    if (key === 'has_opinion_modifier' && get('modifier') === 'sent_gift') return '已收到' + name(get('who')) + '的礼物';
    if (key === 'estate_loyalty') return name(get('estate')) + '的忠诚度' + limit('loyalty');
    if (key === 'is_in_war') return name(get('attacker_leader')) + '作为进攻方，与防守方' + name(get('defender_leader')) + '交战，我方战争分数' + limit('war_score');
    if (key === 'check_variable' && get('which') === 'cas_converted_catholic') return '皈依天主教的省份数量' + limit('value');
    if (key === 'custom_trigger_tooltip') return requireAll(renderList(entries.filter(entry => entry.key !== 'tooltip'))) || unknown;
    if (key === 'calc_true_if') return '至少 ' + gold(get('amount')) + ' 项满足计数判定（' + requireAll(renderList(entries.filter(entry => entry.key !== 'amount'))) + '），需在游戏内核实计数方式';
    if (/^\d+$/.test(key)) return prov(key) + '：' + requireAll(renderList(entries));
    const geographic = /_(area|region)$/.test(key) && (names[key] || dict[key]);
    const label = scopes[key] || (geographic ? name(key) + (get('type') === 'all' ? '的所有省份' : '内的省份') : null)
      || (/^[A-Z]{3}$/.test(key) && (names[key] || dict[key]) ? name(key) : null);
    if (!label) return unknown;
    if (key === 'emperor' && entries.length === 1 && get('always') === 'yes') return '神圣罗马帝国皇帝存在';
    return label + '：' + requireAll(renderList(entries.filter(entry => !geographic || entry.key !== 'type')));
  }
  return renderList(entries);
};