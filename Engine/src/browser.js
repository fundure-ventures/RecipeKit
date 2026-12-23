import { launch } from 'puppeteer';
import { Log } from './logger.js';

export class BrowserManager {
    constructor() {
        this.browser = null;
        this.page = null;
    }

    async initialize() {
        this.browser = await launch({
            headless: !Log.isDebug,
            // Use stdio instead of a local DevTools socket. This keeps headless
            // recipe runs from triggering macOS incoming-connection prompts.
            pipe: true,
            // Needed to run on GitHub Actions
            args: [
                "--no-sandbox",
                "--disable-setuid-sandbox"
              ]
        });
        this.page = await this.browser.newPage();
        await this.setUserAgent(process.env.DEFAULT_USER_AGENT);
        await this.setExtraHTTPHeaders({
            'Accept-Language': process.env.SYSTEM_LANGUAGE
        });
    }

    async setUserAgent(userAgent) {
        await this.page.setUserAgent(userAgent);
    }

    async setExtraHTTPHeaders(headers) {
        await this.page.setExtraHTTPHeaders(headers);
    }

    async setCookies(cookies) {
        if (!Array.isArray(cookies)) {
            cookies = [cookies];
        }
        await this.page.setCookie(...cookies);
    }

    async close() {
        if (this.browser && !Log.isDebug) {
            await this.browser.close();
        }
    }

    async loadPage(url, options) {
        try {
            const response = await this.page.goto(url, {
                waitUntil: 'domcontentloaded',
                timeout: process.env.MIN_PAGE_LOAD_TIMEOUT
            });
            await new Promise(resolve => setTimeout(resolve, 1000));
            if (options?.waitUntil === 'networkidle0') {
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
            if (process.env.GITHUB_ACTIONS === 'true') {
                const state = await this.page.evaluate(() => {
                    if (/just a moment|attention required|access denied|robot check|captcha|please wait|request blocked/i.test(document.title)) return 'access challenge';
                    if (document.querySelector('.anomaly-modal, #challenge-running, #challenge-form, #captcha, iframe[src*="captcha"]')) return 'challenge form';
                    if (!document.body?.innerText.trim()) return 'empty document';
                    return 'document';
                });
                Log.warn('Provider response', new URL(url).hostname, response?.status(), state);
            }
        } catch (error) {
         Log.error(`Error loading page ${url}: ${error.message}`);
        }
    }

    async querySelector(selector) {
        return await this.page.$(selector);
    }

    async countElements(selector) {
        const elements = await this.page.$$(selector);
        return elements.length;
    }
}
