// pages/shopping-list/index.js
Page({
  data: {
    loading: true,
    errorMsg: '',
    ingredients: [], // 购物清单项 [{name: 'xxx', checked: false, dishes: ['菜1', '菜2']}]
    selectedDishes: [], // 选中的菜品列表
    allChecked: false, // 是否全选
    checkedCount: 0, // 已选数量
    mainIngredients: [], // 主料列表
    seasonings: [], // 辅料列表
  },

  onLoad(query) {
    // 解析传递的菜品信息
    let dishes = [];
    
    if (query && query.dishes) {
      try {
        const dishesJson = decodeURIComponent(query.dishes);
        dishes = JSON.parse(dishesJson);
      } catch (e) {
        console.error('解析菜品信息失败:', e);
      }
    }
    
    if (!dishes || dishes.length === 0) {
      this.setData({
        loading: false,
        errorMsg: '没有选中的菜品',
      });
      return;
    }

    this.setData({ selectedDishes: dishes });
    this.loadIngredients(dishes);
  },

  /* =========================
   * 加载菜品原材料
   * ========================= */
  async loadIngredients(dishes) {
    try {
      // 确保 dishes 是数组
      if (!Array.isArray(dishes) || dishes.length === 0) {
        console.error('[shopping-list] dishes 不是有效数组:', dishes);
        this.setData({
          loading: false,
          errorMsg: '菜品数据无效',
        });
        return;
      }

      // 获取所有菜品的原材料
      const allIngredients = [];
      
      for (const dish of dishes) {
        if (!dish || !dish.name) continue;
        
        const ingredients = await this.getDishIngredients(dish);
        if (ingredients && Array.isArray(ingredients) && ingredients.length > 0) {
          allIngredients.push(...ingredients.map(ing => ({
            ...ing,
            dishName: dish.name
          })));
        }
      }

      console.log(`[shopping-list] 📦 总共收集到 ${allIngredients.length} 个原材料项`);
      
      // 合并和去重原材料
      const mergedIngredients = this.mergeIngredients(allIngredients);
      console.log(`[shopping-list] ✅ 合并去重后共 ${mergedIngredients.length} 个原材料`);
      
      // 为每个原材料添加菜品使用标记（用于在表格中显示✓）
      const selectedDishes = this.data.selectedDishes || dishes;
      mergedIngredients.forEach(ingredient => {
        // 创建一个数组，标记该原材料在哪些菜品中使用
        ingredient.dishFlags = selectedDishes.map(dish => {
          return ingredient.dishes && Array.isArray(ingredient.dishes) && ingredient.dishes.includes(dish.name);
        });
      });
      
      // 分离主料和辅料
      // 主料：按菜品顺序分组（第一个菜的所有主料 -> 第二个菜的所有主料 -> ...）
      const mainIngredients = this.groupIngredientsByDish(
        mergedIngredients.filter(item => item.category === '主料'),
        selectedDishes
      );
      
      // 辅料：按菜品顺序分组（第一个菜的所有辅料 -> 第二个菜的所有辅料 -> ...）
      const seasonings = this.groupIngredientsByDish(
        mergedIngredients.filter(item => item.category === '辅料' || !item.category),
        selectedDishes
      );
      
      console.log(`[shopping-list] 📊 主料: ${mainIngredients.length} 个, 辅料: ${seasonings.length} 个`);
      console.log(`[shopping-list] 主料列表:`, mainIngredients.map(i => i.name));
      console.log(`[shopping-list] 辅料列表:`, seasonings.map(i => i.name));
      
      this.updateCheckedStatus(mergedIngredients);
      
      this.setData({
        ingredients: mergedIngredients,
        mainIngredients: mainIngredients,
        seasonings: seasonings,
        loading: false,
      });
    } catch (err) {
      console.error('加载原材料失败:', err);
      this.setData({
        loading: false,
        errorMsg: '加载原材料失败',
      });
    }
  },

  /* =========================
   * 获取单个菜品的原材料
   * ========================= */
  getDishIngredients(dish) {
    return new Promise((resolve) => {
      const dishName = dish.name;
      if (!dishName) {
        resolve([]);
        return;
      }

      // 从 cover 或 cover_url 推断 dish.json 的路径
      let coverPath = dish.cover || dish.cover_url || '';
      if (!coverPath) {
        console.log(`[shopping-list] 菜品 ${dishName} 没有 cover 路径`);
        resolve([]);
        return;
      }

      // 构建 dish.json 的路径
      // 例如: /dishs/2_红烧冬瓜/cover.jpg -> /dishs/2_红烧冬瓜/dish.json
      // 或者: https://cuizhengkun.cn/dishs/2_红烧冬瓜/cover.jpg -> https://cuizhengkun.cn/dishs/2_红烧冬瓜/dish.json
      let dishJsonPath = '';
      
      if (coverPath.includes('/cover.')) {
        // 替换 cover.jpg 或 cover.png 为 dish.json
        dishJsonPath = coverPath.replace(/\/cover\.(jpg|png|jpeg)$/i, '/dish.json');
      } else if (coverPath.endsWith('/')) {
        // 如果路径以 / 结尾，直接拼接
        dishJsonPath = coverPath + 'dish.json';
      } else {
        // 获取目录路径，然后拼接 dish.json
        const lastSlash = coverPath.lastIndexOf('/');
        if (lastSlash !== -1) {
          dishJsonPath = coverPath.substring(0, lastSlash + 1) + 'dish.json';
        } else {
          console.log(`[shopping-list] 无法解析路径: ${coverPath}`);
          resolve([]);
          return;
        }
      }

      // 如果是相对路径，添加基础 URL
      const baseUrl = 'https://cuizhengkun.cn';
      if (dishJsonPath.startsWith('/')) {
        dishJsonPath = baseUrl + dishJsonPath;
      } else if (!dishJsonPath.startsWith('http')) {
        dishJsonPath = baseUrl + '/' + dishJsonPath;
      }

      console.log(`[shopping-list] 获取菜品 ${dishName} 的原材料，路径: ${dishJsonPath}`);

      // 请求 dish.json 文件
      wx.request({
        url: dishJsonPath,
        method: 'GET',
        timeout: 10000,
        success: (res) => {
          if (res.statusCode === 200 && res.data) {
            const dishData = res.data;
            const ingredients = [];

            // 提取主料
            if (dishData.ingredients_category && dishData.ingredients_category.main_ingredients) {
              const mainCount = dishData.ingredients_category.main_ingredients.length;
              dishData.ingredients_category.main_ingredients.forEach((item, idx) => {
                if (item && item.item) {
                  ingredients.push({
                    name: item.item,
                    amount: item.amount || '',
                    category: '主料'
                  });
                  console.log(`[shopping-list] 主料[${idx+1}/${mainCount}]: ${item.item}, amount: ${item.amount || '(空)'}`);
                } else {
                  console.warn(`[shopping-list] 主料[${idx+1}/${mainCount}] 数据无效:`, item);
                }
              });
            } else {
              console.warn(`[shopping-list] 菜品 ${dishName} 没有 main_ingredients`);
            }

            // 提取辅料（调料）
            if (dishData.ingredients_category && dishData.ingredients_category.seasonings) {
              const seasoningCount = dishData.ingredients_category.seasonings.length;
              dishData.ingredients_category.seasonings.forEach((item, idx) => {
                if (item && item.item) {
                  ingredients.push({
                    name: item.item,
                    amount: item.amount || '',
                    category: '辅料'
                  });
                  console.log(`[shopping-list] 辅料[${idx+1}/${seasoningCount}]: ${item.item}, amount: ${item.amount || '(空)'}`);
                } else {
                  console.warn(`[shopping-list] 辅料[${idx+1}/${seasoningCount}] 数据无效:`, item);
                }
              });
            } else {
              console.warn(`[shopping-list] 菜品 ${dishName} 没有 seasonings`);
            }

            console.log(`[shopping-list] ✅ 菜品 ${dishName} 获取到 ${ingredients.length} 个原材料 (主料+辅料)`);
            resolve(ingredients);
          } else {
            console.log(`[shopping-list] dish.json 未返回数据，状态码: ${res.statusCode}`);
            resolve([]);
          }
        },
        fail: (err) => {
          console.log(`[shopping-list] 获取 dish.json 失败，菜品: ${dishName}`, err);
          resolve([]);
        }
      });
    });
  },

  /* =========================
   * 合并和去重原材料
   * ========================= */
  mergeIngredients(allIngredients) {
    const ingredientMap = new Map();

    allIngredients.forEach(item => {
      // 支持多种格式：
      // 1. 字符串格式: "猪肉" 或 "猪肉 500g"
      // 2. 对象格式: {name: "猪肉", amount: "500", unit: "g"}
      // 3. dish.json 格式: {name: "猪肉", amount: "500g", category: "主料"}
      let name, amount, unit, category;
      
      if (typeof item === 'string') {
        // 字符串格式，尝试解析数量和单位
        const parts = item.trim().split(/\s+/);
        name = parts[0];
        if (parts.length > 1) {
          const amountPart = parts.slice(1).join(' ');
          // 尝试提取数量和单位
          const match = amountPart.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z\u4e00-\u9fa5]+)?$/);
          if (match) {
            amount = match[1];
            unit = match[2] || '';
          } else {
            amount = amountPart;
          }
        }
      } else if (typeof item === 'object') {
        name = item.name || item.item || item.material || item.ingredient;
        amount = item.amount || item.quantity || '';
        unit = item.unit || '';
        category = item.category || '';
      }

      const dishName = item.dishName || '';

      if (!name) return;

      // 标准化名称（去除空格，统一大小写）
      const normalizedName = name.trim().toLowerCase();

      if (ingredientMap.has(normalizedName)) {
        // 如果已存在，合并信息
        const existing = ingredientMap.get(normalizedName);
        if (dishName && !existing.dishes.includes(dishName)) {
          existing.dishes.push(dishName);
        }
        // 收集所有数量值到数组中
        if (amount) {
          if (!existing.amountList) {
            existing.amountList = existing.amount ? [existing.amount] : [];
          }
          if (!existing.amountList.includes(amount)) {
            existing.amountList.push(amount);
          }
        }
        // 如果类别不同，保留主料优先（主料 > 辅料）
        if (category && existing.category !== category) {
          if (category === '主料' && existing.category === '辅料') {
            existing.category = '主料';
          }
        }
      } else {
        // 新建条目
        ingredientMap.set(normalizedName, {
          name: name.trim(),
          amount: amount || '',
          amountList: amount ? [amount] : [],
          unit: unit || '',
          category: category || '',
          checked: false,
          dishes: dishName ? [dishName] : []
        });
      }
    });

    // 处理总用量计算
    ingredientMap.forEach((ingredient) => {
      if (ingredient.amountList && ingredient.amountList.length > 0) {
        // 尝试计算总和
        const totalAmount = this.calculateTotalAmount(ingredient.amountList);
        if (totalAmount) {
          ingredient.amount = totalAmount;
        } else {
          // 如果无法计算，显示所有数量（去重后）
          const uniqueAmounts = [...new Set(ingredient.amountList)];
          ingredient.amount = uniqueAmounts.join(' + ');
        }
        // 清理临时数组
        delete ingredient.amountList;
      }
    });

    // 转换为数组，先按类别排序（主料在前），再按名称排序
    return Array.from(ingredientMap.values()).sort((a, b) => {
      // 先按类别排序：主料 > 辅料 > 其他
      const categoryOrder = { '主料': 1, '辅料': 2, '': 3 };
      const aOrder = categoryOrder[a.category] || 3;
      const bOrder = categoryOrder[b.category] || 3;
      if (aOrder !== bOrder) {
        return aOrder - bOrder;
      }
      // 同类别的按名称排序
      return a.name.localeCompare(b.name, 'zh-CN');
    });
  },

  /* =========================
   * 计算总用量（尝试将多个数量相加）
   * ========================= */
  calculateTotalAmount(amountList) {
    if (!amountList || amountList.length === 0) return '';
    if (amountList.length === 1) return amountList[0];

    // 尝试解析数量和单位
    const parsedAmounts = [];
    let commonUnit = null;
    
    for (const amountStr of amountList) {
      if (!amountStr || typeof amountStr !== 'string') continue;
      
      // 尝试匹配 "数字 + 单位" 格式，如 "500g", "250克", "1个"
      const match = amountStr.trim().match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z\u4e00-\u9fa5]+)?$/);
      if (match) {
        const num = parseFloat(match[1]);
        const unit = match[2] || '';
        
        if (commonUnit === null) {
          commonUnit = unit;
        } else if (commonUnit !== unit) {
          // 单位不一致，无法计算总和
          return null;
        }
        
        parsedAmounts.push(num);
      } else {
        // 无法解析的数量（如 "适量"、"少许"），无法计算总和
        return null;
      }
    }

    // 如果所有数量都可以解析且单位一致，计算总和
    if (parsedAmounts.length === amountList.length && parsedAmounts.length > 0) {
      const total = parsedAmounts.reduce((sum, num) => sum + num, 0);
      // 如果是整数，显示为整数；否则保留一位小数
      const totalStr = total % 1 === 0 ? total.toString() : total.toFixed(1);
      return commonUnit ? `${totalStr}${commonUnit}` : totalStr;
    }

    return null;
  },

  /* =========================
   * 按菜品顺序分组原材料（主料）
   * ========================= */
  groupIngredientsByDish(ingredients, dishes) {
    if (!ingredients || ingredients.length === 0) return [];
    if (!dishes || dishes.length === 0) return ingredients;

    const result = [];
    const added = new Set(); // 记录已添加的原材料（去重）

    // 按菜品顺序遍历
    for (const dish of dishes) {
      const dishName = dish.name;
      if (!dishName) continue;

      // 找出属于当前菜品的主料
      const dishIngredients = ingredients
        .filter(ing => {
          // 检查该原材料是否属于当前菜品
          if (ing.dishes && Array.isArray(ing.dishes)) {
            return ing.dishes.includes(dishName);
          }
          return false;
        })
        .filter(ing => !added.has(ing.name.toLowerCase())); // 过滤掉已添加的

      // 按名称排序后添加
      dishIngredients.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
      
      for (const ing of dishIngredients) {
        result.push(ing);
        added.add(ing.name.toLowerCase());
      }
    }

    // 添加未被任何菜品标记但属于主料的原材料（兜底）
    ingredients.forEach(ing => {
      const normalizedName = ing.name.toLowerCase();
      if (!added.has(normalizedName)) {
        result.push(ing);
        added.add(normalizedName);
      }
    });

    return result;
  },

  /* =========================
   * 更新勾选状态统计
   * ========================= */
  updateCheckedStatus(ingredients) {
    const checkedCount = ingredients.filter(item => item.checked).length;
    const allChecked = ingredients.length > 0 && checkedCount === ingredients.length;
    
    this.setData({
      checkedCount,
      allChecked
    });
  },

  /* =========================
   * 切换勾选状态
   * ========================= */
  toggleCheck(e) {
    const index = parseInt(e.currentTarget.dataset.index);
    const category = e.currentTarget.dataset.category;
    
    let ingredients = [...this.data.ingredients];
    
    // 根据类别找到正确的索引
    if (category === 'main') {
      // 主料：index 就是 mainIngredients 中的索引
      const mainIndex = index;
      const mainIngredients = [...this.data.mainIngredients];
      mainIngredients[mainIndex].checked = !mainIngredients[mainIndex].checked;
      
      // 更新 ingredients 中对应的项
      const ingredientName = mainIngredients[mainIndex].name;
      const ingredientIndex = ingredients.findIndex(ing => ing.name === ingredientName);
      if (ingredientIndex !== -1) {
        ingredients[ingredientIndex].checked = mainIngredients[mainIndex].checked;
      }
      
      this.setData({ mainIngredients });
    } else if (category === 'seasoning') {
      // 辅料：需要加上主料的数量
      const seasoningIndex = index - this.data.mainIngredients.length;
      const seasonings = [...this.data.seasonings];
      seasonings[seasoningIndex].checked = !seasonings[seasoningIndex].checked;
      
      // 更新 ingredients 中对应的项
      const ingredientName = seasonings[seasoningIndex].name;
      const ingredientIndex = ingredients.findIndex(ing => ing.name === ingredientName);
      if (ingredientIndex !== -1) {
        ingredients[ingredientIndex].checked = seasonings[seasoningIndex].checked;
      }
      
      this.setData({ seasonings });
    }
    
    this.updateCheckedStatus(ingredients);
    this.setData({ ingredients });
  },

  /* =========================
   * 全选/取消全选
   * ========================= */
  toggleAll() {
    const allChecked = this.data.allChecked;
    const ingredients = this.data.ingredients.map(item => ({
      ...item,
      checked: !allChecked
    }));
    
    // 更新主料和辅料
    const mainIngredients = this.data.mainIngredients.map(item => ({
      ...item,
      checked: !allChecked
    }));
    const seasonings = this.data.seasonings.map(item => ({
      ...item,
      checked: !allChecked
    }));
    
    this.updateCheckedStatus(ingredients);
    this.setData({ 
      ingredients,
      mainIngredients,
      seasonings
    });
  },

  /* =========================
   * 返回
   * ========================= */
  goBack() {
    wx.navigateBack();
  },
});
