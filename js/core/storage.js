class Storage {
  static get(key) {
    return JSON.parse(localStorage.getItem(key)) || null;
  }

  static set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  static remove(key) {
    localStorage.removeItem(key);
  }
}

// 儲存範例
Storage.set('test', { message: '這是儲存的資料' });