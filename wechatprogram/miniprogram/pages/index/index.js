// pages/index/index.js
Page({
  data: {
    loading: true,
    errorMsg: '',
    currentDish: null,

    // ===== 目标 =====
    // 兼容：新增四品类（荤菜/素菜/海鲜/汤羹）。
    // 注意：现有接口字段 item.type 可能仍是“荤菜/素菜”，海鲜/汤羹需要接口支持或通过映射补齐。
    selectedCount: { '荤菜': 0, '素菜': 0, '海鲜': 0, '汤羹': 0 },
    target: { '荤菜': 1, '素菜': 1, '海鲜': 1, '汤羹': 1 },
    selectedList: { '荤菜': [], '素菜': [], '海鲜': [], '汤羹': [] },
    finished: false,

    // ===== 核心遍历状态 =====
    allDishes: [],
    cursor: 0,
    round: 1,
    maxRounds: 2,

    // ===== UI =====
    cardX: 0,
    cardRotate: 0,
    swipeHint: '',
    deciding: false,

    // 四等分进度：0/25/50/75/100
    progressPercent: 0,
    progressStep: 0, // 0~4，每选一个菜 +1

    // 当前用户正在选择的品类（底部按钮）
    activeCategory: '荤菜',

    replacingDish: null,
    shareImageUrl: '',

    // ===== 引导/动画（仅首次） =====
    guideShown: false,
    showSwipeGuide: false,
    firstCardAnim: false,

    historySaved: false,

    // 选菜上限：满 4 个立即进入总结页
    maxPick: 4,
  },

  onLoad(options) {
    // 历史续选模式：/pages/index/index?continue=1&dishes=...
    // 必须放在最前面，避免被“options.dishes -> 分享总结页”分支抢先 return
    const isContinue = options && (options.continue === '1' || options.mode === 'continue');
    if (options && options.dishes && isContinue) {
      try {
        const parsed = JSON.parse(decodeURIComponent(options.dishes));
        const dishes = Array.isArray(parsed) ? parsed : [];

        // 按现有页面结构构造成 {荤菜:[], 素菜:[]}，并做 URL 补全
        const selectedList = { '荤菜': [], '素菜': [] };
        const selectedCount = { '荤菜': 0, '素菜': 0 };
        const baseUrl = 'https://cuizhengkun.cn';

        dishes
          .filter((d) => d && d.name)
          .forEach((d) => {
            const type = d.type === '素菜' ? '素菜' : '荤菜';
            let coverUrl = d.cover_url || d.cover || '';
            if (coverUrl && coverUrl.startsWith('/')) coverUrl = baseUrl + coverUrl;
            else if (coverUrl && !coverUrl.startsWith('http')) coverUrl = baseUrl + '/' + coverUrl;

            selectedList[type].push({ name: d.name, cover_url: coverUrl });
            selectedCount[type] += 1;
          });

        this.setData({
          selectedList,
          selectedCount,
          finished: false,
          currentDish: null,
          replacingDish: null,
          historySaved: false,
          loading: true,
          errorMsg: '',
        });

        this.loadAllMenus();
        return;
      } catch (e) {
        console.warn('[index] continue dishes parse failed:', e);
        // 解析失败回落到正常流程
      }
    }

    // 检查是否是从分享链接进入（携带菜单数据）
    if (options && options.dishes) {
      try {
        const dishesJson = decodeURIComponent(options.dishes);
        const dishes = JSON.parse(dishesJson);

        // 兼容：链接里带了 dishes 但解析后不是有效数组/为空，则按正常流程加载
        if (!Array.isArray(dishes) || dishes.length === 0) {
          throw new Error('invalid dishes payload');
        }

        // ✅ 修复：总结页是 6 个固定槽位（荤0/荤1/素0/素1/荤2/素2）。
        // 历史页传入的 6 道菜可能“荤/素”分布不均（例如 6 道全是荤），
        // 直接按 type 装入 selectedList 会导致素菜[2] 等槽位为空，从而出现“右下角没菜”。
        // 这里改为：按“传入顺序”依次填充 6 个槽位，不再依赖 type 分配。
        const fixedSlots = [
          { type: '荤菜', index: 0 },
          { type: '荤菜', index: 1 },
          { type: '素菜', index: 0 },
          { type: '素菜', index: 1 },
          { type: '荤菜', index: 2 },
          { type: '素菜', index: 2 },
        ];

        const selectedList = { '荤菜': [null, null, null], '素菜': [null, null, null] };
        const baseUrl = 'https://cuizhengkun.cn';

        dishes
          .filter((d) => d && d.name)
          .slice(0, 6)
          .forEach((dish, i) => {
            const slot = fixedSlots[i];
            if (!slot) return;

            let coverUrl = dish.cover_url || dish.cover || '';
            if (coverUrl && coverUrl.startsWith('/')) {
              coverUrl = baseUrl + coverUrl;
            } else if (coverUrl && !coverUrl.startsWith('http')) {
              coverUrl = baseUrl + '/' + coverUrl;
            }

            selectedList[slot.type][slot.index] = {
              name: dish.name,
              cover_url: coverUrl, // 允许为空，后续补齐
            };
          });

        const selectedCount = {
          '荤菜': selectedList['荤菜'].filter(Boolean).length,
          '素菜': selectedList['素菜'].filter(Boolean).length,
        };

        const total = selectedCount['荤菜'] + selectedCount['素菜'];
        const nextTarget = total > 4 ? { '荤菜': 3, '素菜': 3 } : { '荤菜': 2, '素菜': 2 };

        this.loadAllMenusForSharedMenu(selectedList, selectedCount, nextTarget);
        return;
      } catch (e) {
        console.error('解析分享菜单数据失败:', e);
        // 关键修复：带了 dishes 但无效时，明确回落到“选菜页正常流程”，避免误进入总结页
        this.setData({
          selectedCount: { '荤菜': 0, '素菜': 0 },
          selectedList: { '荤菜': [], '素菜': [] },
          finished: false,
          currentDish: null,
          replacingDish: null,
          errorMsg: '',
          loading: true,
        });
        this.loadAllMenus();
        return;
      }
    }

    // 正常加载流程
    this.setData({
      finished: false,
      currentDish: null,
      replacingDish: null,
      errorMsg: '',
      loading: true,
    });

    this.loadAllMenus();
  },

  onUnload() {
    if (this._guideTimer) clearTimeout(this._guideTimer);
    if (this._animTimer) clearTimeout(this._animTimer);
  },

  noop() {},

  /* =========================
   * 图片加载事件
   * ========================= */
  onImgLoad() {
    // 图片加载成功，不需要特殊处理
  },

  onImgError() {
    // 图片加载失败，不需要特殊处理
  },

  /**
   * 将接口返回的 type 统一映射为四品类。
   * - 现有接口若仅返回“素菜/荤菜”，则会落在对应两类。
   * - “海鲜/汤羹”需要接口返回同名 type，或你在这里按规则映射（例如靠 tags/name 关键字）。
   */
  normalizeType(rawType) {
    const t = (rawType || '').trim();
    if (t === '海鲜') return '海鲜';
    if (t === '汤羹' || t === '汤' || t === '羹') return '汤羹';
    if (t === '素菜') return '素菜';
    // 默认归为荤菜
    return '荤菜';
  },

  /**
   * 还需要该品类吗
   */
  needThisType(type) {
    return (this.data.selectedCount[type] || 0) < (this.data.target[type] || 0);
  },

  /**
   * 底部品类按钮点击
   */
  onSelectCategory(e) {
    const category = e?.currentTarget?.dataset?.category;
    if (!category) return;

    // ✅ 如果当前是“从总结页补位/替换”模式：
    // 需要同时更新 replacingDish.type，否则 advance() 会一直按旧 type 过滤，导致上面永远显示同一类（如荤菜）。
    if (this.data.replacingDish) {
      this.setData({
        activeCategory: category,
        replacingDish: {
          ...this.data.replacingDish,
          type: category,
        },
        errorMsg: '',
      }, () => {
        this.advance();
      });
      return;
    }

    this.setData({
      activeCategory: category,
      errorMsg: '',
    }, () => {
      // 切换品类后，直接推进到该品类的下一个候选
      this.advance();
    });
  },

  /**
   * 计算四等分进度条
   */
  updateProgressAfterPick() {
    const step = Math.min(4, (this.data.progressStep || 0) + 1);
    const percent = Math.round((step / 4) * 100);
    this.setData({
      progressStep: step,
      progressPercent: percent,
    });
  },

  /* =========================
   * 从分享链接加载菜单数据
   * ========================= */
  loadAllMenusForSharedMenu(selectedList, selectedCount, targetOverride) {
    const url = 'https://cuizhengkun.cn/api/getmenu?QTY=10000';
    console.log('[getmenu-shared] load all for shared menu:', url);

    wx.request({
      url,
      method: 'GET',
      timeout: 20000,
      success: (res) => {
        console.log('[getmenu-shared] API 响应状态:', res.statusCode);
        console.log('[getmenu-shared] 响应数据类型:', typeof res.data, '是否为数组:', Array.isArray(res.data));

        if (res.statusCode !== 200 || !Array.isArray(res.data)) {
          console.error('[getmenu-shared] 数据格式错误:', {
            statusCode: res.statusCode,
            isArray: Array.isArray(res.data),
            dataType: typeof res.data,
            data: res.data
          });
          this.setData({
            loading: false,
            errorMsg: '接口返回异常',
          });
          return;
        }

        console.log(`[getmenu-shared] ✅ 总数据量: ${res.data.length}`);

        // 检查前几个数据的 version 字段
        if (res.data.length > 0) {
          console.log('[getmenu-shared] 前5个数据的详细信息:', res.data.slice(0, 5).map(item => ({
            name: item?.name,
            version: item?.version,
            versionType: typeof item?.version,
            type: item?.type,
            cover: item?.cover,
            cover_url: item?.cover_url,
          })));
        }

        // 只保留 version 为 2 的菜品（兼容数字和字符串格式）
        const version2Dishes = res.data.filter(item => {
          if (!item) return false;
          const version = item.version;
          return version === 2 || version === '2' || version === '2.0';
        });

        console.log(`[getmenu-shared] ✅ Version 2 数据量: ${version2Dishes.length}`);

        // 兼容：如果接口没有 version=2 的数据，则回退使用全部数据（避免页面空白/无法替换）
        const sourceDishes = version2Dishes.length > 0 ? version2Dishes : res.data;
        if (version2Dishes.length === 0) {
          console.warn('[getmenu-shared] 回退：使用全部菜品数据（未筛选 version=2）');
          const allVersions = [...new Set(res.data.map(item => item?.version))];
          console.log('[getmenu-shared] 所有不同的 version 值:', allVersions);
        }

        // 基础 URL，用于拼接相对路径
        const baseUrl = 'https://cuizhengkun.cn';

        // ✅ 避免控制台刷屏：用计数汇总代替逐条 console.log
        let missingItemCount = 0;
        let missingNameCount = 0;
        let missingTypeCount = 0;
        let missingCoverCount = 0;

        const normalized = sourceDishes
          .map(item => {
            if (!item) {
              missingItemCount++;
              return null;
            }
            if (!item.name) {
              missingNameCount++;
              return null;
            }
            if (!item.type) {
              missingTypeCount++;
              return null;
            }

            // ✅ 兼容 shared 分支：优先 cover，没有则用 cover_url
            let coverUrl = item.cover || item.cover_url;
            if (!coverUrl) {
              missingCoverCount++;
              return null;
            }

            if (coverUrl && coverUrl.startsWith('/')) {
              coverUrl = baseUrl + coverUrl;
            } else if (coverUrl && !coverUrl.startsWith('http')) {
              coverUrl = baseUrl + '/' + coverUrl;
            }

            return {
              name: item.name,
              statType: this.normalizeType(item.type),
              cover_url: encodeURI(coverUrl),
            };
          })
          .filter(Boolean);

        if (missingItemCount || missingNameCount || missingTypeCount || missingCoverCount) {
          console.warn('[getmenu-shared] normalized: 跳过数据汇总:', {
            missingItemCount,
            missingNameCount,
            missingTypeCount,
            missingCoverCount,
          });
        }

        console.log(`[getmenu-shared] ✅ 最终处理后的数据量: ${normalized.length}`);
        if (normalized.length > 0) {
          console.log('[getmenu-shared] 前3个处理后的数据:', normalized.slice(0, 3));
        } else {
          console.error('[getmenu-shared] ❌ 处理后数据为空！');
        }

        // 去重
        const map = new Map();
        normalized.forEach(d => map.set(d.cover_url, d));
        const dishes = Array.from(map.values());

        // ✅ 修复点：对传入的 selectedList 做一次“按 name 补全 cover_url”
        const nameToCover = new Map();
        normalized
          .filter(Boolean)
          .forEach((d) => {
            if (d?.name && d?.cover_url) nameToCover.set(d.name, d.cover_url);
          });

        const patchSelectedList = (list) => {
          const out = { '荤菜': [], '素菜': [] };
          ['荤菜', '素菜'].forEach((t) => {
            (list[t] || []).forEach((it) => {
              if (!it || !it.name) return;
              const patchedCover = it.cover_url || it.cover || nameToCover.get(it.name) || '';
              out[t].push({ name: it.name, cover_url: patchedCover });
            });
          });
          return out;
        };

        const fixedSelectedList = patchSelectedList(selectedList);
        const fixedSelectedCount = {
          '荤菜': (fixedSelectedList['荤菜'] || []).length,
          '素菜': (fixedSelectedList['素菜'] || []).length,
        };

        this.setData({
          loading: false,
          errorMsg: '',
          allDishes: this.shuffle(Array.from(new Map(normalized.filter(Boolean).map((d) => [d.name, d])).values())),
          selectedList: fixedSelectedList,
          selectedCount: fixedSelectedCount,
          target: targetOverride || this.data.target,
          finished: true,
          currentDish: null,
          replacingDish: null,
          historySaved: false,
        }, () => {
          this.saveHistoryIfNeeded();
        });
      },
      fail: (err) => {
        this.setData({
          loading: false,
          errorMsg: '网络请求失败',
        });
      },
    });
  },

  /* =========================
   * 一次性拉取所有菜
   * ========================= */
  loadAllMenus() {
    const url = 'https://cuizhengkun.cn/api/getmenu?QTY=10000';
    console.log('[getmenu] load all:', url);

    wx.request({
      url,
      method: 'GET',
      timeout: 20000,
      success: (res) => {
        console.log('[getmenu] API 响应状态:', res.statusCode);
        console.log('[getmenu] 响应数据类型:', typeof res.data, '是否为数组:', Array.isArray(res.data));
        
        if (res.statusCode !== 200 || !Array.isArray(res.data)) {
          console.error('[getmenu] 数据格式错误:', {
            statusCode: res.statusCode,
            isArray: Array.isArray(res.data),
            dataType: typeof res.data,
            data: res.data
          });
          this.setData({
            loading: false,
            errorMsg: '接口返回异常',
          });
          return;
        }

        console.log(`[getmenu] ✅ 总数据量: ${res.data.length}`);
        
        // 检查前几个数据的 version 字段
        if (res.data.length > 0) {
          console.log('[getmenu] 前5个数据的详细信息:', res.data.slice(0, 5).map(item => ({
            name: item?.name,
            version: item?.version,
            versionType: typeof item?.version,
            type: item?.type,
            cover: item?.cover,
            cover_url: item?.cover_url
          })));
        }

        // 只保留 version 为 2 的菜品（兼容数字和字符串格式）
        const version2Dishes = res.data.filter(item => {
          if (!item) {
            return false;
          }
          const version = item.version;
          const isVersion2 = version === 2 || version === '2' || version === '2.0';
          return isVersion2;
        });

        console.log(`[getmenu] ✅ Version 2 数据量: ${version2Dishes.length}`);
        
        // 兼容：如果接口没有 version=2 的数据，则回退使用全部数据（避免页面空白）
        const sourceDishes = version2Dishes.length > 0 ? version2Dishes : res.data;
        if (version2Dishes.length === 0) {
          console.warn('[getmenu] 回退：使用全部菜品数据（未筛选 version=2）');
        }
        
         if (version2Dishes.length === 0) {
           console.warn('[getmenu] ⚠️ 没有找到 Version 2 的菜品！');
           const allVersions = [...new Set(res.data.map((item) => item?.version))];
           console.log('[getmenu] 所有不同的 version 值:', allVersions);
         }

         // 基础 URL，用于拼接相对路径
         const baseUrl = 'https://cuizhengkun.cn';

         // ✅ 避免控制台刷屏：用计数汇总代替逐条 console.log
         let missingItemCount = 0;
         let missingNameCount = 0;
         let missingTypeCount = 0;
         let missingCoverCount = 0;

         const normalized = sourceDishes
           .map((item) => {
             if (!item) {
               missingItemCount++;
               return null;
             }
             if (!item.name) {
               missingNameCount++;
               return null;
             }
             if (!item.type) {
               missingTypeCount++;
               return null;
             }
             
             // 兼容新旧格式：优先使用 cover，如果没有则使用 cover_url
             let coverUrl = item.cover || item.cover_url;
             if (!coverUrl) {
               missingCoverCount++;
               return null;
             }
             
             // 如果是相对路径，转换为完整 URL
             if (coverUrl && coverUrl.startsWith('/')) {
               coverUrl = baseUrl + coverUrl;
             } else if (coverUrl && !coverUrl.startsWith('http')) {
               coverUrl = baseUrl + '/' + coverUrl;
             }
             
             return {
               name: item.name,
               statType: this.normalizeType(item.type),
               cover_url: encodeURI(coverUrl),
             };
           })
           .filter(Boolean);

        if (missingItemCount || missingNameCount || missingTypeCount || missingCoverCount) {
          console.warn('[getmenu] normalized: 跳过数据汇总:', {
            missingItemCount,
            missingNameCount,
            missingTypeCount,
            missingCoverCount,
          });
        }

        console.log(`[getmenu] ✅ 最终处理后的数据量: ${normalized.length}`);
        if (normalized.length > 0) {
          console.log('[getmenu] 前3个处理后的数据:', normalized.slice(0, 3));
        } else {
          console.error('[getmenu] ❌ 处理后数据为空！');
        }

        // 去重
        const map = new Map();
        normalized.forEach(d => map.set(d.cover_url, d));
        const dishes = Array.from(map.values());

        if (dishes.length < 50) {
          console.warn('⚠️ 菜品总数不足 50，当前：', dishes.length);
        }

        this.setData({
          allDishes: this.shuffle(dishes),
          cursor: 0,
          round: 1,
          loading: false,
        });

        this.advance();
      },
      fail: () => {
        this.setData({
          loading: false,
          errorMsg: '网络请求失败',
        });
      },
    });
  },

  /* =========================
   * 洗牌
   * ========================= */
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  },

  /* =========================
   * 推进到下一个菜
   * ========================= */
  advance() {
    // 检查是否完成（非替换模式）
    if (!this.data.replacingDish && this.isFinished()) {
      this.setData({ finished: true, currentDish: null }, () => {
        this.saveHistoryIfNeeded();
      });
      return;
    }

    // 检查数据有效性
    let { allDishes, cursor, round, maxRounds } = this.data;
    if (!allDishes || allDishes.length === 0) {
      // 如果没有菜品数据，返回总结页面
      if (this.data.replacingDish && this.data.replacingDish.isEmptySlot && this.data.replacingDish.index >= 2) {
        this.setData({
          finished: true,
          currentDish: null,
          deciding: false,
          replacingDish: null,
          errorMsg: '暂无可用菜品',
        });
        return;
      }
      this.setData({
        finished: true,
        currentDish: null,
        errorMsg: '暂无可用菜品',
        replacingDish: null,
      });
      return;
    }

    // 确定需要匹配的类型
    // - 替换模式：仍沿用 replacingDish.type
    // - 正常模式：使用用户选择的 activeCategory
    const targetType = this.data.replacingDish
      ? this.data.replacingDish.type
      : (this.data.activeCategory || null);

    // 统计匹配类型的菜品数量
    const matchingDishes = allDishes.filter(d => {
      if (!d) return false;
      if (targetType) {
        return d.statType === targetType;
      }
      return this.needThisType(d.statType);
    });

    // 如果没有匹配的菜品，直接返回总结页面
    if (matchingDishes.length === 0) {
      console.warn('[advance] 没有匹配类型的菜品，返回总结页面');
      this.handleAdvanceComplete();
      return;
    }

    // 防止无限循环：设置最大尝试次数
    // 最多尝试：所有菜品数量 × 轮数 × 2（安全系数）
    const maxAttempts = Math.max(allDishes.length * maxRounds * 2, 1000);
    let attempts = 0;
    const startCursor = cursor;
    const startRound = round;
    let consecutiveSkips = 0; // 连续跳过的菜品数量

    while (attempts < maxAttempts) {
      attempts++;
      
      // 检查是否遍历完当前轮
      if (cursor >= allDishes.length) {
        if (round < maxRounds) {
          // 进入下一轮
          round += 1;
          cursor = 0;
          allDishes = this.shuffle(allDishes);
          this.setData({ round, cursor, allDishes });
          consecutiveSkips = 0; // 新的一轮，重置计数
          continue;
        }

        // 已遍历完所有轮次，返回总结页面
        this.handleAdvanceComplete();
        return;
      }

      // 如果连续跳过的菜品数量超过总菜品数，说明没有匹配的菜品
      if (consecutiveSkips >= allDishes.length) {
        console.warn('[advance] 连续跳过所有菜品，没有匹配的菜品，返回总结页面');
        this.handleAdvanceComplete();
        return;
      }

      // 如果已经回到起始位置且尝试次数超过总菜品数，说明已经完整遍历一轮
      if (round === startRound && cursor === startCursor && attempts > allDishes.length) {
        console.warn('[advance] 已完整遍历一轮回到起始位置，返回总结页面');
        this.handleAdvanceComplete();
        return;
      }

      const dish = allDishes[cursor];
      if (!dish) {
        cursor++;
        consecutiveSkips++;
        continue;
      }

      // 替换模式：只允许选择同类型的菜
      if (this.data.replacingDish) {
        if (dish.statType !== this.data.replacingDish.type) {
          cursor++;
          consecutiveSkips++;
          continue;
        }
      } else {
        // 正常模式：如果用户已选定品类，则只展示该品类；否则按 needThisType
        if (this.data.activeCategory) {
          if (dish.statType !== this.data.activeCategory) {
            cursor++;
            consecutiveSkips++;
            continue;
          }
        } else {
          if (!this.needThisType(dish.statType)) {
            cursor++;
            consecutiveSkips++;
            continue;
          }
        }
      }

      // 找到匹配的菜品，显示它
      cursor++; // 在找到匹配菜品后更新cursor
      consecutiveSkips = 0; // 重置连续跳过计数
      const shouldGuide = !this.data.guideShown && !this.data.replacingDish;
      this.setData({
        currentDish: dish,
        cursor,
        deciding: false,
        cardX: 0,
        cardRotate: 0,
        swipeHint: '',
        guideShown: shouldGuide ? true : this.data.guideShown,
        showSwipeGuide: shouldGuide ? true : this.data.showSwipeGuide,
        firstCardAnim: shouldGuide ? true : false,
        errorMsg: '',
      });

      if (shouldGuide) {
        if (this._animTimer) clearTimeout(this._animTimer);
        this._animTimer = setTimeout(() => {
          this.setData({ firstCardAnim: false });
        }, 680);
      }
      return;
    }

    // 如果达到最大尝试次数，返回总结页面
    console.warn('[advance] 达到最大尝试次数，返回总结页面');
    this.handleAdvanceComplete();
  },

  /* =========================
   * 处理遍历完成的情况
   * ========================= */
  handleAdvanceComplete() {
    // 如果是在添加额外菜品模式下，返回总结页面
    if (this.data.replacingDish && this.data.replacingDish.isEmptySlot && this.data.replacingDish.index >= 2) {
      this.setData({
        finished: true,
        currentDish: null,
        deciding: false,
        replacingDish: null,
        errorMsg: '',
      }, () => {
        this.saveHistoryIfNeeded();
      });
      return;
    }

    // 其他情况
    this.setData({
      finished: true,
      currentDish: null,
      errorMsg: '所有菜已遍历两轮',
      replacingDish: null,
    }, () => {
      this.saveHistoryIfNeeded();
    });
  },

  /* =========================
   * 手势逻辑
   * ========================= */
  onTouchStart(e) {
    if (this.data.deciding || this.data.finished) return;
    // 用户第一次触摸屏幕时，隐藏引导提示
    if (this.data.showSwipeGuide) {
      this.setData({ showSwipeGuide: false });
      if (this._guideTimer) clearTimeout(this._guideTimer);
    }
    this.startX = e.touches[0].clientX;
  },

  onTouchMove(e) {
    if (this.data.deciding || this.data.finished) return;
    const dx = e.touches[0].clientX - this.startX;
    // 更敏感的滑动检测，让反馈更早出现
    const threshold = 40; // 降低阈值，让反馈更早触发
    this.setData({
      cardX: dx,
      cardRotate: dx / 10,
      swipeHint: dx > threshold ? 'accept' : dx < -threshold ? 'reject' : '',
    });
  },

  onTouchEnd() {
    if (this.data.deciding || this.data.finished) return;
    if (this.data.cardX > 120) this.accept();
    else if (this.data.cardX < -120) this.reject();
    else this.resetCard();
  },

  accept() {
    if (this.data.deciding || this.data.finished) return;
    const dish = this.data.currentDish;
    if (!dish) return;

    this.setData({ deciding: true });

    const type = dish.statType;
    const replacingDish = this.data.replacingDish;

    const selectedCount = { ...this.data.selectedCount };
    const selectedList = {
      '荤菜': [...(this.data.selectedList['荤菜'] || [])],
      '素菜': [...(this.data.selectedList['素菜'] || [])],
      '海鲜': [...(this.data.selectedList['海鲜'] || [])],
      '汤羹': [...(this.data.selectedList['汤羹'] || [])],
    };

    if (replacingDish) {
      // ✅ 写回固定槽位：永远写到 baseType/baseIndex（用户点的那个第三行位置），而不是当前筛选 type
      const slotType = replacingDish.baseType || replacingDish.type;
      const slotIndex = Number.isFinite(replacingDish.baseIndex) ? replacingDish.baseIndex : replacingDish.index;

      while (selectedList[slotType].length <= slotIndex) {
        selectedList[slotType].push(null);
      }

      const wasEmpty = !selectedList[slotType][slotIndex];
      selectedList[slotType][slotIndex] = {
        name: dish.name,
        cover_url: dish.cover_url,
      };

      if (wasEmpty) {
        selectedCount[slotType] = (selectedCount[slotType] || 0) + 1;
      }
    } else {
      selectedCount[type] = (selectedCount[type] || 0) + 1;
      selectedList[type].push({ name: dish.name, cover_url: dish.cover_url });

      this.updateProgressAfterPick();
    }

    const reachedMax = !replacingDish && this.getPickedTotal(selectedCount) >= (this.data.maxPick || 4);

    this.setData({
      selectedCount,
      selectedList,
      replacingDish: null,
      finished: reachedMax ? true : this.data.finished,
      currentDish: reachedMax ? null : this.data.currentDish,
    }, () => {
      if (replacingDish) {
        this.setData({
          finished: true,
          currentDish: null,
          deciding: false,
          historySaved: false,
        }, () => {
          this.saveHistoryIfNeeded();
        });
        return;
      }

      if (reachedMax) {
        const legacyList = this.toLegacySummarySlots(this.data.selectedList);
        const legacyCount = {
          '荤菜': (legacyList['荤菜'] || []).filter(Boolean).length,
          '素菜': (legacyList['素菜'] || []).filter(Boolean).length,
          '海鲜': 0,
          '汤羹': 0,
        };

        this.setData({
          selectedList: legacyList,
          selectedCount: legacyCount,
          deciding: false,
        }, () => {
          this.saveHistoryIfNeeded();
        });
        return;
      }

      this.setData({ deciding: false }, () => {
        this.afterDecision();
      });
    });
  },

  reject() {
    if (this.data.deciding || this.data.finished) return;

    // 决策锁，防止连点/连滑导致状态错乱
    this.setData({ deciding: true }, () => {
      this.resetCard();

      if (this.data.replacingDish) {
        // 替换模式或添加额外菜品模式，继续选择
        this.setData({ deciding: false }, () => this.advance());
        return;
      }

      this.setData({ deciding: false }, () => this.afterDecision());
    });
  },

  /**
   * 将当前选择的菜品按“展示槽位顺序”输出（兼容旧的总结页 6 槽位布局）。
   * 说明：目前总结页 WXML 仍按固定槽位渲染（荤0/荤1/素0/素1/荤2/素2）。
   * 当我们改成“最多选 4 个”后，如果仍按 type 分桶 push，会出现“槽位缺菜”。
   * 这里统一把已选菜拍平成数组，再按固定槽位依次填充。
   */
  toLegacySummarySlots(selectedList = this.data.selectedList) {
    const safe = selectedList || { '荤菜': [], '素菜': [], '海鲜': [], '汤羹': [] };

    // 以用户选择顺序拍平：先荤/素/海鲜/汤羹的数组顺序（与保存历史/分享保持一致）
    const flat = [];
    const pushArr = (arr, type) => {
      (arr || []).forEach((d) => {
        if (d && d.name) flat.push({ name: d.name, cover_url: d.cover_url || '', type });
      });
    };
    pushArr(safe['荤菜'], '荤菜');
    pushArr(safe['素菜'], '素菜');
    pushArr(safe['海鲜'], '海鲜');
    pushArr(safe['汤羹'], '汤羹');

    const maxPick = this.data.maxPick || 4;
    const picked = flat.slice(0, maxPick);

    // 旧布局固定 6 槽位（不改 WXML 的前提下，先保证前两行正确展示）
    const fixedSlots = [
      { type: '荤菜', index: 0 },
      { type: '荤菜', index: 1 },
      { type: '素菜', index: 0 },
      { type: '素菜', index: 1 },
      { type: '荤菜', index: 2 },
      { type: '素菜', index: 2 },
    ];

    const out = {
      '荤菜': [null, null, null],
      '素菜': [null, null, null],
    };

    picked.forEach((dish, i) => {
      const slot = fixedSlots[i];
      if (!slot) return;
      out[slot.type][slot.index] = { name: dish.name, cover_url: dish.cover_url || '' };
    });

    return out;
  },

  /**
   * 决策完成后的统一收口：
   * - 重置卡片状态
   * - 若已达上限/完成则进入总结并保存
   * - 否则继续 advance()
   */
  afterDecision() {
    // 这里不要动 deciding（由 accept/reject 的回调释放锁），只做流程收口
    this.resetCard();

    // 选菜上限优先：满 maxPick 直接进入总结
    if (!this.data.replacingDish && this.getPickedTotal() >= (this.data.maxPick || 4)) {
      const legacyList = this.toLegacySummarySlots(this.data.selectedList);
      const legacyCount = {
        '荤菜': (legacyList['荤菜'] || []).filter(Boolean).length,
        '素菜': (legacyList['素菜'] || []).filter(Boolean).length,
        '海鲜': 0,
        '汤羹': 0,
      };

      this.setData({
        finished: true,
        currentDish: null,
        replacingDish: null,
        selectedList: legacyList,
        selectedCount: legacyCount,
      }, () => {
        this.saveHistoryIfNeeded();
      });
      return;
    }

    // 兜底：如果满足旧的完成条件，也进入总结
    if (!this.data.replacingDish && this.isFinished()) {
      const legacyList = this.toLegacySummarySlots(this.data.selectedList);
      const legacyCount = {
        '荤菜': (legacyList['荤菜'] || []).filter(Boolean).length,
        '素菜': (legacyList['素菜'] || []).filter(Boolean).length,
        '海鲜': 0,
        '汤羹': 0,
      };

      this.setData({
        finished: true,
        currentDish: null,
        replacingDish: null,
        selectedList: legacyList,
        selectedCount: legacyCount,
      }, () => {
        this.saveHistoryIfNeeded();
      });
      return;
    }

    // 正常推进下一道
    this.advance();
  },

  /**
   * 左上角“点菜历史”入口
   */
  onGoHistory() {
    wx.navigateTo({
      url: '/pages/history/index',
    });
  },

  /**
   * 点击“不喜欢”按钮（与左滑一致）
   */
  onRejectTap() {
    this.reject();
  },

  /**
   * 点击“喜欢”按钮（与右滑一致）
   */
  onAcceptTap() {
    this.accept();
  },

  /**
   * 点击“一键转发”前先准备分享数据
   * 目标：分享出去的内容==当前总结页看到的菜；对方打开链接要落在同样的总结页。
   */
  onShareClick() {
    // 直接以 summary 页正在渲染的 selectedList 为准（不要再二次映射），避免“分享的菜不是我看到的”。
    const selectedList = this.data.selectedList || {};

    const dishes = [];
    const push = (type) => {
      (selectedList[type] || []).forEach((d) => {
        if (!d || !d.name) return;
        dishes.push({
          name: d.name,
          // 兼容 cover_url / cover 两种字段名
          cover_url: d.cover_url || d.cover || '',
          type,
        });
      });
    };

    // 按当前 summary 的槽位顺序取：先荤菜再素菜（与 summary 的固定槽位布局一致）
    push('荤菜');
    push('素菜');
    push('海鲜');
    push('汤羹');

    const maxPick = this.data.maxPick || 4;
    const finalDishes = dishes.filter((d) => d && d.name).slice(0, maxPick);

    if (finalDishes.length === 0) {
      wx.showToast({ title: '请先选菜再转发', icon: 'none' });
      return;
    }

    this.setData({ _shareDishes: finalDishes }, () => {
      // ✅ 只记录“最终被分享出去”的菜：用户点分享按钮时写入历史
      this.saveHistoryIfNeeded({ sharedOnly: true });
    });

    if (wx.showShareMenu) {
      wx.showShareMenu({ withShareTicket: false });
    }
  },

  onShareAppMessage() {
    const prepared = Array.isArray(this.data._shareDishes) ? this.data._shareDishes : null;
    const dishes = prepared && prepared.length > 0
      ? prepared
      : (() => {
          const selectedList = this.data.selectedList || {};
          const list = [];
          ['荤菜', '素菜', '海鲜', '汤羹'].forEach((type) => {
            (selectedList[type] || []).forEach((d) => {
              if (d && d.name) list.push({ name: d.name, cover_url: d.cover || d.cover_url || '', type });
            });
          });
          return list.slice(0, this.data.maxPick || 4);
        })();

    const imageUrl = dishes.length > 0 ? (dishes[0].cover_url || '') : '';

    if (dishes.length > 0) {
      // ✅ 关键：分享出去后，对方落地到 index 总结页（同页面同布局），而不是 share/entry.
      // 注：index 页 onLoad 已有 dishes 解析逻辑，会直接进入 finished 总结。
      const sharePath = `/pages/index/index?mode=share&dishes=${encodeURIComponent(JSON.stringify(dishes))}`;
      return {
        title: `我选了${Math.min(dishes.length, this.data.maxPick || 4)}道菜，来看看吧！`,
        path: sharePath,
        imageUrl,
      };
    }

    return {
      title: '今晚吃什么？用这个小程序一键搞定',
      path: '/pages/index/index',
      imageUrl,
    };
  },

  /**
   * 将本次选择写入云数据库 user_history
   * @param {{sharedOnly?: boolean}} opts - sharedOnly=true 表示仅在存在 _shareDishes 时才保存，并以其为准
   */
  async saveHistoryIfNeeded(opts = {}) {
    const { sharedOnly = false } = opts || {};

    if (this.data.historySaved) return;
    if (!this.data.finished) return;

    // sharedOnly：必须是“用户准备分享”的那份菜
    if (sharedOnly) {
      const shared = this.data._shareDishes;
      if (!Array.isArray(shared) || shared.length === 0) return;
    }

    const maxPick = this.data.maxPick || 4;

    // ✅ 优先用分享菜（确保历史==分享出去的内容）
    const shared = Array.isArray(this.data._shareDishes) ? this.data._shareDishes : null;
    const finalDishesFromShare = shared && shared.length > 0
      ? shared
          .filter((d) => d && d.name)
          .map((d) => ({
            name: d.name,
            cover_url: d.cover_url || d.cover || '',
            type: d.type || '荤菜',
          }))
          .slice(0, maxPick)
      : null;

    // 非 sharedOnly 时兜底：仍允许从 selectedList 提取（比如未来你想保留“自动保存”能力）
    const selectedList = this.data.selectedList || { '荤菜': [], '素菜': [], '海鲜': [], '汤羹': [] };
    const dishes = [];

    const pushDish = (d, type) => {
      if (!d || !d.name) return;
      const coverUrl = d.cover_url || d.cover || '';
      dishes.push({ name: d.name, cover_url: coverUrl, type });
    };

    if (!finalDishesFromShare) {
      (selectedList['荤菜'] || []).forEach((d) => pushDish(d, '荤菜'));
      (selectedList['素菜'] || []).forEach((d) => pushDish(d, '素菜'));
      (selectedList['海鲜'] || []).forEach((d) => pushDish(d, '海鲜'));
      (selectedList['汤羹'] || []).forEach((d) => pushDish(d, '汤羹'));
    }

    const finalDishes = (finalDishesFromShare || dishes).filter((d) => d && d.name).slice(0, maxPick);
    if (finalDishes.length === 0) return;

    try {
      if (!wx.cloud) {
        console.warn('[history] wx.cloud not available');
        return;
      }

      wx.cloud.init({ env: 'cloud1-8gn0jvm0a6303076', traceUser: true });

      const db = wx.cloud.database();
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const day = String(now.getDate()).padStart(2, '0');
      const dateKey = `${y}-${m}-${day}`;

      let openid = '';
      try {
        const o = await wx.cloud.callFunction({ name: 'quickstartFunctions', data: { type: 'getOpenId' } });
        openid = o?.result?.openid || '';
      } catch (e) {
        openid = '';
      }

      await db.collection('user_history').add({
        data: {
          dateKey,
          createdAt: db.serverDate(),
          dishes: finalDishes,
          openid,
          appVersion: 1,
        }
      });

      this.setData({ historySaved: true });
      console.log('[history] saved');
    } catch (err) {
      console.error('[history] save failed:', err);
    }
  },

  onRestart() {
    this.setData({
      selectedCount: { '荤菜': 0, '素菜': 0, '海鲜': 0, '汤羹': 0 },
      selectedList: { '荤菜': [], '素菜': [], '海鲜': [], '汤羹': [] },
      finished: false,
      cursor: 0,
      round: 1,
      replacingDish: null,
      errorMsg: '',
      progressPercent: 0,
      progressStep: 0,
      activeCategory: '荤菜',
      historySaved: false,
    });

    // 如果已经有菜品数据，直接重新开始遍历；否则重新拉取
    if (this.data.allDishes && this.data.allDishes.length > 0) {
      this.setData({
        allDishes: this.shuffle(this.data.allDishes),
        loading: false,
      });
      this.advance();
    } else {
      this.loadAllMenus();
    }
  },

  resetCard() {
    this.setData({
      cardX: 0,
      cardRotate: 0,
      swipeHint: '',
      deciding: false,
    });
  },

  /**
   * 计算当前已选总数（四品类合计）
   */
  getPickedTotal(selectedCount = this.data.selectedCount) {
    const s = selectedCount || {};
    return (s['荤菜'] || 0) + (s['素菜'] || 0) + (s['海鲜'] || 0) + (s['汤羹'] || 0);
  },

  isFinished() {
    // 选菜上限优先：满 4 就算完成
    if (this.getPickedTotal() >= (this.data.maxPick || 4)) return true;

    // 兜底：仍保留原先按 target 达标的完成逻辑
    const s = this.data.selectedCount;
    const t = this.data.target;
    return (s['荤菜'] || 0) >= (t['荤菜'] || 0)
      && (s['素菜'] || 0) >= (t['素菜'] || 0)
      && (s['海鲜'] || 0) >= (t['海鲜'] || 0)
      && (s['汤羹'] || 0) >= (t['汤羹'] || 0);
  },

  /* =========================
   * 打开菜谱
   * ========================= */
  onOpenRecipe(e) {
    const ds = e?.currentTarget?.dataset || {};
    const name = ds.name || '';
    const coverUrl = ds.cover_url || ds.coverUrl || '';

    if (!coverUrl) {
      wx.showToast({ title: '缺少菜品图片地址', icon: 'none' });
      return;
    }

    const url = `/pages/recipe/index?name=${encodeURIComponent(name)}&cover_url=${encodeURIComponent(coverUrl)}`;
    wx.navigateTo({ url });
  },

  /**
   * 生成购物清单：把当前总结页的菜品带到 /pages/shopping-list/index
   */
  onGenerateShoppingList() {
    // 总结页当前展示的菜（兼容 legacy 槽位结构）
    const legacyList = this.toLegacySummarySlots(this.data.selectedList);
    const dishes = [];
    (legacyList['荤菜'] || []).forEach((d) => d && d.name && dishes.push({ ...d, type: '荤菜' }));
    (legacyList['素菜'] || []).forEach((d) => d && d.name && dishes.push({ ...d, type: '素菜' }));

    const maxPick = this.data.maxPick || 4;
    const payload = encodeURIComponent(JSON.stringify(dishes.slice(0, maxPick)));

    wx.navigateTo({
      url: `/pages/shopping-list/index?dishes=${payload}`,
    });
  },

  /**
   * 总结页：删除某个槽位的菜
   */
  onDeleteDish(e) {
    const type = e?.currentTarget?.dataset?.type;
    const index = Number(e?.currentTarget?.dataset?.index);
    if (!type || Number.isNaN(index)) return;

    const selectedList = { ...this.data.selectedList };
    const list = (selectedList[type] || []).slice();
    if (!list[index]) return;

    list[index] = null;
    selectedList[type] = list;

    const selectedCount = { ...this.data.selectedCount };
    selectedCount[type] = Math.max(0, (selectedCount[type] || 0) - 1);

    // 删除后仍停留在总结页（finished=true），允许用户点“+”补位
    this.setData({ selectedList, selectedCount, historySaved: false }, () => {
      // 允许再次保存一次最新结果
      this.saveHistoryIfNeeded();
    });
  },

  /**
   * 总结页：替换某个槽位的菜（进入替换模式）
   */
  onReplaceDish(e) {
    const type = e?.currentTarget?.dataset?.type;
    const index = Number(e?.currentTarget?.dataset?.index);
    if (!type || Number.isNaN(index)) return;

    this.setData({
      finished: false,
      errorMsg: '',
      activeCategory: type,
      // ✅ baseType/baseIndex 记录“要写回的槽位”；type 用于候选过滤，可被底部按钮切换
      replacingDish: { type, index, isEmptySlot: false, baseType: type, baseIndex: index },
      currentDish: null,
    }, () => {
      this.advance();
    });
  },

  /**
   * 总结页：点击空槽位（旧版本叫 onAddToEmptySlot）
   */
  onAddToEmptySlot(e) {
    const type = e?.currentTarget?.dataset?.type;
    const index = Number(e?.currentTarget?.dataset?.index);
    if (!type || Number.isNaN(index)) return;

    this.setData({
      finished: false,
      errorMsg: '',
      activeCategory: type,
      // ✅ baseType/baseIndex 记录“要写回的槽位”；type 用于候选过滤，可被底部按钮切换
      replacingDish: { type, index, isEmptySlot: true, baseType: type, baseIndex: index },
      currentDish: null,
    }, () => {
      this.advance();
    });
  },

  /**
   * 总结页：某些空槽位用的是 onAddExtraDish（兼容旧 WXML dataset）
   */
  onAddExtraDish(e) {
    const type = e?.currentTarget?.dataset?.targetType;
    const index = Number(e?.currentTarget?.dataset?.targetIndex);
    if (!type || Number.isNaN(index)) return;

    this.setData({
      finished: false,
      errorMsg: '',
      activeCategory: type,
      // ✅ baseType/baseIndex 记录“要写回的槽位”；type 用于候选过滤，可被底部按钮切换
      replacingDish: { type, index, isEmptySlot: true, baseType: type, baseIndex: index },
      currentDish: null,
    }, () => {
      this.advance();
    });
  },
});
