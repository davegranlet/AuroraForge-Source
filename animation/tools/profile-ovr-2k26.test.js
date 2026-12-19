'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {calculateRating,ratingFromScore,THRESHOLDS}=require('./profile-ovr-2k26');
test('reference OVR honors every inclusive cutoff and the sparse lower ratings',()=>{
  assert.equal(THRESHOLDS.length,44);
  for(let i=0;i<THRESHOLDS.length;i++){
    const row=THRESHOLDS[i];assert.equal(ratingFromScore(row.cutoff),row.rating);
    assert.equal(ratingFromScore(row.cutoff-1e-8),THRESHOLDS[i+1]?.rating??30);
  }
  assert.equal(ratingFromScore(0),30);assert.equal(ratingFromScore(1000),100);
});
test('reference score uses the main attributes only and validates input',()=>{
  const isolated=Array(24).fill(0);isolated[0]=100;
  assert.ok(Math.abs(calculateRating(isolated).hiddenScore-6.5224180696)<1e-12);
  assert.equal(calculateRating(Array(24).fill(0)).overall,30);
  assert.equal(calculateRating(Array(24).fill(100)).overall,100);
  for(const values of [[],Array(24).fill(-1),Array(24).fill(256),Array(24).fill('90'),Array(24).fill(1.5)])assert.throws(()=>calculateRating(values));
  for(const score of [NaN,Infinity,'90'])assert.throws(()=>ratingFromScore(score));
});
