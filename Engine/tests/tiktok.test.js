import { test, expect } from 'bun:test';
import { publicPost } from '../src/tiktok.js';

const page = 'https://www.tiktok.com/@demo/video/42';
const sample = { id: '42', privateItem: false, desc: 'Walk',
    author: { name: 'unused' }, video: { cover: 'https://p16.tiktokcdn.com/test.jpg', playAddr: 'unused' } };
const payload = item => JSON.stringify({
    __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: item } } }
});

test('exposes only the matching public caption and a trusted cover', () => {
    expect(JSON.parse(publicPost(payload(sample), page))).toEqual({ caption: 'Walk', cover: sample.video.cover });
    const other = { ...sample, video: { cover: 'https://example.org/untrusted' } };
    expect(JSON.parse(publicPost(payload(other), page))).toEqual({ caption: 'Walk' });
});

test('ignores malformed data, private posts, unrelated pages and IDs', () => {
    expect(publicPost('invalid', page)).toBe('');
    expect(publicPost(payload({ ...sample, privateItem: true }), page)).toBe('');
    expect(publicPost(payload(sample), page + '1')).toBe('');
    expect(publicPost(payload(sample), 'https://example.com/@demo/video/42')).toBe('');
});
