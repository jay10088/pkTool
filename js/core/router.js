// 上一個頁面的網址（站內換頁時才有），給「返回原處」用
let previous = null;
export const previousHash = () => previous;

export class Router {
  constructor(defaultRoute = '#/home') {
    this.routes = {};
    this.defaultRoute = defaultRoute;
    this.navId = 0;
  }

  addRoute(path, module) {
    this.routes[path] = module;
  }

  init() {
    window.addEventListener('hashchange', (e) => {
      previous = new URL(e.oldURL).hash || null;
      this.loadRoute();
    });
    this.loadRoute();
  }

  // '#/shiny/sv' → 路由 '#/shiny'，params ['sv']
  match(hash) {
    const [, base = '', ...params] = hash.split('/');
    const path = `#/${base}`;
    if (this.routes[path]) return { module: this.routes[path], params };
    return { module: this.routes[this.defaultRoute], params: [] };
  }

  async loadRoute() {
    const navId = ++this.navId;
    const { module: route, params } = this.match(window.location.hash);
    if (!route) return;

    try {
      // 路徑相對於本檔案（js/core/），模組位於 js/modules/
      const module = await import(`../modules/${route}.js`);
      // 載入期間使用者已切到別頁，就不渲染這頁
      if (navId !== this.navId) return;
      module.default?.({ params });
    } catch (err) {
      console.error(`載入路由模組失敗：${route}`, err);
    }
  }
}
