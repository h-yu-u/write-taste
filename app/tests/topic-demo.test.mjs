import test from 'node:test';
import assert from 'node:assert/strict';
import { topicAttention } from '../demo/topic-data.mjs';
import { layout } from '../demo/topic-river.js';

test('官网示例的四个主题可按日期查看，日期范围和标记保持一致', () => {
  for (const days of [7,30,90]) {
    const data=topicAttention(days);
    assert.deepEqual(data.legend.map(b=>b.label), ['研发效率','产品探索','阅读','生活']);
    assert.equal(data.series.length,days);
    assert.equal(data.series.at(-1).day,'2026-12-30');
    assert.equal(data.showcase,days===30);
    assert.equal(data.marker?.day,days===7?undefined:'2026-12-23');
    for (const {counts} of data.series) for (const count of Object.values(counts)) {
      assert(Number.isSafeInteger(count) && count>=0);
    }
  }
});

test('官网示例在桌面和窄屏保留四条完整色带和生活话题标记', () => {
  for (const width of [390,1440]) {
    const plot=layout(topicAttention(30),width,350,54);
    assert.equal(plot.bands.length,4);
    assert.equal(plot.mark.label,'生活话题上升');
    assert.equal(plot.mark.x,plot.X(22));
    for (const [i,band] of plot.bands.entries()) {
      assert(band.tag.x>0 && band.tag.x<width);
      for (const [k,point] of band.edge.entries()) {
        assert(point.bottom>=point.top && point.top>=0 && point.bottom<=plot.h);
        if(i>0)assert.equal(point.top,plot.bands[i-1].edge[k].bottom);
      }
    }
  }
});
