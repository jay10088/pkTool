export class Router {
  constructor(defaultRoute = '#/home') {
    this.routes = {};
    this.defaultRoute = defaultRoute;
  }

  addRoute(path, module) {
    this.routes[path] = module;
  }

  init() {
    window.addEventListener('hashchange', () => this.loadRoute());
    this.loadRoute();
  }

  async loadRoute() {
    const hash = window.location.hash;
    const route = this.routes[hash] || this.routes[this.defaultRoute];
    if (!route) return;

    try {
      // 路徑相對於本檔案（js/core/），模組位於 js/modules/
      const module = await import(`../modules/${route}.js`);
      module.default?.();
    } catch (err) {
      console.error(`載入路由模組失敗：${route}`, err);
    }
  }
}
