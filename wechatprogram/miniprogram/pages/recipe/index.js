Page({
  data: {
    name: '',
    coverUrl: '',
    loading: true,
    errorMsg: '',
    steps: [],
  },

  onLoad(query) {
    const name = query?.name ? decodeURIComponent(query.name) : '';
    const coverUrl = query?.cover_url ? decodeURIComponent(query.cover_url) : '';
    this.setData({ name, coverUrl, loading: true, errorMsg: '', steps: [] });

    if (!coverUrl) {
      this.setData({ loading: false, errorMsg: '缺少 cover_url 参数' });
      return;
    }

    const baseDir = this.getBaseDir(coverUrl);
    this.loadStepImages(baseDir);
  },

  /** =========================
   *  🔑 分享统一入口（关键新增）
   *  ========================= */
  onShareAppMessage() {
    return {
      title: this.data.name
        ? `这道菜不错：${this.data.name}`
        : '这道菜不错，用这个小程序看看',
      path: 'pages/share/entry'
    };
  },

  getBaseDir(coverUrl) {
    // coverUrl 形如 https://.../dishs/xxx/cover.jpg 或 cover.png
    const lastSlash = coverUrl.lastIndexOf('/');
    if (lastSlash === -1) return coverUrl;
    return coverUrl.slice(0, lastSlash + 1); // 带尾随 /
  },

  async loadStepImages(baseDir) {
    // 方法1: 尝试从 dish.json 读取步骤信息
    const dishJsonPath = baseDir + 'dish.json';
    
    try {
      const dishData = await this.loadDishJson(dishJsonPath);
      if (dishData && dishData.cooking_methods && Array.isArray(dishData.cooking_methods) && dishData.cooking_methods.length > 0) {
        // 从 dish.json 读取步骤图片
        const steps = dishData.cooking_methods.map(method => ({
          url: baseDir + (method.image_file || `${method.step}.jpg`),
          text: method.text || '',
          step: method.step || 0
        }));
        
        this.setData({ steps, loading: false, errorMsg: '' });
        return;
      }
    } catch (err) {
      console.log('[recipe] 无法从 dish.json 加载步骤:', err);
    }

    // 方法2: 回退到探测模式（兼容旧格式）
    // 尝试多种格式：1.jpg, 1.png, 1.jpeg, 2.jpg, 2.png...
    const maxSteps = 30;
    const imageExtensions = ['jpg', 'png', 'jpeg', 'webp'];
    const steps = [];

    for (let i = 1; i <= maxSteps; i++) {
      let found = false;
      for (const ext of imageExtensions) {
        const url = `${baseDir}${i}.${ext}`;
        const ok = await this.probeImage(url);
        if (ok) {
          steps.push({ url, step: i });
          found = true;
          break;
        }
      }
      if (!found) break; // 如果所有格式都不存在，停止探测
    }

    if (!steps.length) {
      this.setData({
        loading: false,
        errorMsg: '未找到步骤图片',
      });
      return;
    }

    this.setData({ steps, loading: false, errorMsg: '' });
  },

  /* =========================
   * 加载 dish.json 文件
   * ========================= */
  loadDishJson(dishJsonPath) {
    return new Promise((resolve, reject) => {
      // 如果是相对路径，添加基础 URL
      const baseUrl = 'https://cuizhengkun.cn';
      let fullPath = dishJsonPath;
      if (dishJsonPath.startsWith('/')) {
        fullPath = baseUrl + dishJsonPath;
      } else if (!dishJsonPath.startsWith('http')) {
        fullPath = baseUrl + '/' + dishJsonPath;
      }

      wx.request({
        url: fullPath,
        method: 'GET',
        timeout: 10000,
        success: (res) => {
          if (res.statusCode === 200 && res.data) {
            resolve(res.data);
          } else {
            reject(new Error(`HTTP ${res.statusCode}`));
          }
        },
        fail: (err) => {
          reject(err);
        }
      });
    });
  },

  probeImage(url) {
    return new Promise((resolve) => {
      wx.getImageInfo({
        src: url,
        success: () => resolve(true),
        fail: () => resolve(false),
      });
    });
  },
});
