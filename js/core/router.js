class Router {
  constructor() {
    this.routes = {};
    this.currentRoute = window.location.hash;
  }

  init() {
    window.addEventListener('hashchange', () => {
      this.currentRoute = window.location.hash;
      this.loadRoute();
    });

    this.loadRoute();
  }

  loadRoute() {
    const route = this.routes[this.currentRoute] || this.routes['#/home'];
    if (route) {
      import(`./modules/${route}.js`).then(module => {
        module.default?.();
      });
    }
  }

  addRoute(path, module) {
    this.routes[path] = module;
  }
}

// 註冊基本路由
const router = new Router();
router.addRoute('#/home', 'demo-module');