Page({
  data: {
    loading: true,
    errorMsg: '',
    groups: [],

    // 关键新增：勾选的菜品（跨日期/记录）
    selectedMap: {}, // { [selectKey]: true }
    selectedDishes: [], // [{name, cover_url, type}]

    // 最大可选数
    maxSelect: 6,
  },

  onShow() {
    this.loadHistory();
  },

  async loadHistory() {
    this.setData({ loading: true, errorMsg: '' });

    try {
      if (!wx.cloud) {
        this.setData({ loading: false, errorMsg: '当前基础库不支持云能力' });
        return;
      }

      const db = wx.cloud.database();
      const collection = db.collection('user_history');

      const res = await collection.orderBy('createdAt', 'desc').limit(200).get();
      const list = Array.isArray(res.data) ? res.data : [];

      // 分组：按 dateKey (YYYY-MM-DD)
      const map = new Map();
      list.forEach((r) => {
        const date = r.dateKey || this.formatDateKey(r.createdAt);
        if (!map.has(date)) map.set(date, []);
        map.get(date).push({
          ...r,
          createdAtText: this.formatTimeText(r.createdAt),
        });
      });

      // 将 dishes 打上可勾选字段（checked + _selectKey）
      const selectedMap = this.data.selectedMap || {};
      const groups = Array.from(map.entries()).map(([date, records]) => ({
        date,
        records: records.map((rec) => {
          const rid = rec._id || `${rec.dateKey || ''}-${rec.createdAtText || ''}`;
          const dishes = (rec.dishes || []).map((d, idx) => {
            const key = `${rid}-${idx}-${d?.name || ''}`;
            return {
              ...d,
              _selectKey: key,
              checked: !!selectedMap[key],
            };
          });
          return {
            ...rec,
            dishes,
          };
        }),
      }));

      this.setData({ loading: false, groups });
    } catch (err) {
      console.error('[history] load failed:', err);
      this.setData({ loading: false, errorMsg: '加载失败，请稍后重试' });
    }
  },

  // checkbox-group 的唯一入口：由系统返回当前选中的 value 列表
  onDishGroupChange(e) {
    const values = Array.isArray(e?.detail?.value) ? e.detail.value : [];
    const maxSelect = this.data.maxSelect || 6;

    // 超过上限：回滚到上一次的 selectedMap 状态
    if (values.length > maxSelect) {
      wx.showToast({ title: '最多只能选6个菜', icon: 'none' });

      const prevSelectedMap = this.data.selectedMap || {};
      const selectedDishes = [];
      const groups = (this.data.groups || []).map((g) => ({
        ...g,
        records: (g.records || []).map((r) => ({
          ...r,
          dishes: (r.dishes || []).map((d) => {
            const checked = !!prevSelectedMap[d._selectKey];
            if (checked) {
              selectedDishes.push({ name: d.name, cover_url: d.cover_url, type: d.type });
            }
            return { ...d, checked, isDuplicate: false };
          }),
        })),
      }));

      // 回滚时也重新计算重复标记
      const dupNameCount = Object.create(null);
      selectedDishes.forEach((it) => {
        const n = (it?.name || '').trim();
        if (!n) return;
        dupNameCount[n] = (dupNameCount[n] || 0) + 1;
      });

      const patchedGroups = groups.map((g) => ({
        ...g,
        records: (g.records || []).map((r) => ({
          ...r,
          dishes: (r.dishes || []).map((d) => {
            if (!d.checked) return { ...d, isDuplicate: false };
            const name = (d?.name || '').trim();
            return { ...d, isDuplicate: !!name && (dupNameCount[name] || 0) > 1 };
          }),
        })),
      }));

      this.setData({ selectedDishes, groups: patchedGroups });
      return;
    }

    const selectedMap = {};
    values.forEach((k) => {
      selectedMap[k] = true;
    });

    // 先收集已选菜
    const selectedDishes = [];
    const pickedDishRefs = []; // { selectKey, name }

    (this.data.groups || []).forEach((g) => {
      (g.records || []).forEach((r) => {
        (r.dishes || []).forEach((d) => {
          const checked = !!selectedMap[d._selectKey];
          if (checked) {
            selectedDishes.push({ name: d.name, cover_url: d.cover_url, type: d.type });
            pickedDishRefs.push({ selectKey: d._selectKey, name: (d?.name || '').trim() });
          }
        });
      });
    });

    // 统计重复（按 name）
    const dupNameCount = Object.create(null);
    pickedDishRefs.forEach((it) => {
      if (!it.name) return;
      dupNameCount[it.name] = (dupNameCount[it.name] || 0) + 1;
    });

    // 回填到 groups
    const groups = (this.data.groups || []).map((g) => ({
      ...g,
      records: (g.records || []).map((r) => ({
        ...r,
        dishes: (r.dishes || []).map((d) => {
          const checked = !!selectedMap[d._selectKey];
          const name = (d?.name || '').trim();
          const isDuplicate = checked && !!name && (dupNameCount[name] || 0) > 1;
          return { ...d, checked, isDuplicate };
        }),
      })),
    }));

    this.setData({ selectedMap, selectedDishes, groups });
  },

  // 基于勾选的菜，继续选菜（作为选菜页的初始选中项）
  onContinueSelect() {
    const dishes = this.data.selectedDishes || [];
    const n = dishes.length;

    if (!n) {
      wx.showToast({ title: '请先勾选菜品', icon: 'none' });
      return;
    }

    if (n > (this.data.maxSelect || 6)) {
      wx.showToast({ title: '最多只能选择6个菜', icon: 'none' });
      return;
    }

    const encoded = encodeURIComponent(JSON.stringify(dishes));

    // 新规则：<4 进入选菜界面继续补齐；>=4 直接总结
    if (n < 4) {
      wx.navigateTo({
        url: `/pages/index/index?continue=1&dishes=${encoded}`,
      });
      return;
    }

    wx.navigateTo({
      url: `/pages/index/index?dishes=${encoded}`,
    });
  },

  formatDateKey(d) {
    if (!d) return '';
    const dt = typeof d === 'number' ? new Date(d) : new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  formatTimeText(d) {
    if (!d) return '';
    const dt = typeof d === 'number' ? new Date(d) : new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    const h = String(dt.getHours()).padStart(2, '0');
    const m = String(dt.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  },
});
