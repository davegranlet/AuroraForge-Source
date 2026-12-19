'use strict';
// Observed Tribute 26 v1.7.0 editor calculation, not a verified game formula.
const WEIGHTS=Object.freeze([0.065224180696,0.050066569988,0.08084201416,0.067628887401,0.03864348436,0.011121632424,0.051405830271,0.053263265604,0.027827062758,0.027071607692,0.008978453709,0.049213110889,0.025607893421,0.015650849146,0.05224817081,0.04819150797,0.066579243901,0.067879428103,0.037819407931,0.015137237254,0.013536727594,0.036774304593,0.041728163237,0.047560966088]);
const CUTOFFS=[90.42085315,86.5,84.6766614,82.473561875,81.39539385,80.42085315,79.287752175,78.385869511771,77.403754204412,76.51583505,75.455222843102,75.028089625,74.179086674999,73.367624746757,72.52554289071,71.496331766651,70.518116899749,70.226308797607,69.386642384351,68.569814088487,67.518712259196,66.559305949652,66.105343911652,65.2699855,64.538257495888,63.530013767733,62.519818896398,62.11325259741,61.375638821846,60.598149275,59.679762925,58.56970485,58.248910600001,57.593522025,56.729207625001,55.610012800001,55.301824125,54.668095475,53.4427746,52.640589,51.755693125,50.305411425,45.0005,35.0006];
const THRESHOLDS=Object.freeze(CUTOFFS.map((cutoff,i)=>Object.freeze({cutoff,rating:i<41?100-i:[58,56,44][i-41]})));
function ratingFromScore(score){
  if(typeof score!=='number'||!Number.isFinite(score))throw new Error('Hidden score must be finite');
  return THRESHOLDS.find(row=>score>=row.cutoff)?.rating??30;
}
function calculateRating(attributes){
  if(!Array.isArray(attributes)||attributes.length!==24||attributes.some(v=>typeof v!=='number'||!Number.isInteger(v)||v<0||v>255))throw new Error('Supply exactly 24 uint8 attributes');
  let hiddenScore=0;
  for(let i=0;i<24;i++)hiddenScore+=attributes[i]*WEIGHTS[i];
  return {hiddenScore,overall:ratingFromScore(hiddenScore),basis:'Tribute 26 v1.7.0 editor reference; game behavior unverified'};
}
module.exports={calculateRating,ratingFromScore,THRESHOLDS,WEIGHTS};
