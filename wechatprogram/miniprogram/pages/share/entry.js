// pages/share/entry.js
Page({
  data: {
    dishes: [],
    loading: true,
  },

  onLoad(query) {
    // 解析分享传递的菜品信息
    let dishes = [];
    
    if (query && query.dishes) {
      try {
        const dishesJson = decodeURIComponent(query.dishes);
        dishes = JSON.parse(dishesJson);
      } catch (e) {
        console.error('解析分享菜品信息失败:', e);
      }
    }
    
    // 如果没有分享菜品信息，直接跳转到选菜界面
    if (!dishes || dishes.length === 0) {
      wx.redirectTo({
        url: '/pages/index/index'
      });
      return;
    }
    
    this.setData({
      dishes: dishes,
      loading: false,
    });
  },

  // 点击菜品，查看烹饪方法
  onOpenRecipe(e) {
    const coverUrl = e.currentTarget.dataset.cover_url;
    const name = e.currentTarget.dataset.name || '';
    if (!coverUrl) return;
    wx.navigateTo({
      url: `/pages/recipe/index?cover_url=${encodeURIComponent(coverUrl)}&name=${encodeURIComponent(name)}`,
    });
  },

  // 返回首页
  goToHome() {
    wx.redirectTo({
      url: '/pages/index/index'
    });
  },

  onShareAppMessage() {
    // 如果有菜品信息，继续分享
    const dishes = this.data.dishes || [];
    if (dishes.length > 0) {
      const dishesJson = JSON.stringify(dishes);
      const encodedDishes = encodeURIComponent(dishesJson);
      return {
        title: `我选了${dishes.length}道菜，来看看吧！`,
        path: `pages/share/entry?dishes=${encodedDishes}`
      };
    }
    return {
      title: '今晚吃什么？我用这个小程序解决了',
      path: 'pages/share/entry'
    };
  }
});
  