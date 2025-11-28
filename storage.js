const redis = require('redis');

class Storage {
  constructor() {
    this.client = null;
    this.isReady = false;
  }

  async init() {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    
    this.client = redis.createClient({
      url: redisUrl,
      socket: {
        reconnectStrategy: (retries) => {
          if (retries > 10) {
            console.error('Redis reconnection failed after 10 attempts');
            return new Error('Redis reconnection limit exceeded');
          }
          return Math.min(retries * 100, 3000);
        }
      }
    });

    this.client.on('error', (err) => {
      console.error('Redis Client Error:', err);
    });

    this.client.on('connect', () => {
      console.log('Redis client connected');
    });

    this.client.on('ready', () => {
      this.isReady = true;
      console.log('Redis client ready');
    });

    await this.client.connect();
  }

  async getPage(pagePath) {
    if (!this.isReady) {
      throw new Error('Redis client not ready');
    }
    
    const key = `page:${pagePath}`;
    const content = await this.client.get(key);
    return content;
  }

  async savePage(pagePath, content) {
    if (!this.isReady) {
      throw new Error('Redis client not ready');
    }
    
    // Ensure content is a string
    const contentStr = content === null || content === undefined ? '' : String(content);
    
    const key = `page:${pagePath}`;
    const versionKey = `version:${pagePath}`;
    
    // Increment version number
    const version = await this.client.incr(versionKey);
    
    await this.client.set(key, contentStr);
    
    // Also update last modified timestamp
    const metaKey = `meta:${pagePath}`;
    await this.client.set(metaKey, Date.now().toString());
    
    return version;
  }

  async getPageWithVersion(pagePath) {
    if (!this.isReady) {
      throw new Error('Redis client not ready');
    }
    
    const key = `page:${pagePath}`;
    const versionKey = `version:${pagePath}`;
    
    const [content, version] = await Promise.all([
      this.client.get(key),
      this.client.get(versionKey)
    ]);
    
    return {
      content: content || '',
      version: version ? parseInt(version) : 0
    };
  }

  async deletePage(pagePath) {
    if (!this.isReady) {
      throw new Error('Redis client not ready');
    }
    
    const key = `page:${pagePath}`;
    const metaKey = `meta:${pagePath}`;
    await this.client.del([key, metaKey]);
  }

  async close() {
    if (this.client) {
      await this.client.quit();
      this.isReady = false;
      console.log('Redis client closed');
    }
  }
}

module.exports = new Storage();
