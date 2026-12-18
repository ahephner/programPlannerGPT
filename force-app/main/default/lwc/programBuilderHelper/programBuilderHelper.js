const hold = () => console.log('hey');

const appTotal = (prod) =>{
 
    let total = prod.reduce((a, b)=>{
        return Number(a + (b.Unit_Price__c * b.Units_Required__c))
    }, 0)
    
    
    total = roundRate(total, 2)
    return total; 
}

const alreadyAdded = (newId, list) =>{
    let index = list.findIndex(x => x.Product__c === newId);
    let found = index < 0 ? false : true;
    return found;
}
//this will set the number of required units based on rate. 
const unitsRequired = (uOFM, rate, areaS, unitS, spotTreat = 100) => {
  let req = 0
  let roundHundred; 
  const treatedArea = areaS * (Number(spotTreat)/100)
  if(rate/unitS === 1){
    let round = uOFM.includes('Acre')?(((rate/43.56)*(treatedArea/1000)))/unitS : ((rate*(treatedArea/1000))/unitS);
    //req = round-Math.floor(round) !=0 && (round - Math.floor(round)) >= 0.25 ? Math.floor(round) + 1 : Math.floor(round);
    roundHundred = uOFM.includes('Acre') ? (((treatedArea/43.56)*(treatedArea/1000))/unitS) : ((rate*(treatedArea/1000))/unitS);
    
  }else{
    //req = uOFM.includes('Acre') ? Math.ceil((((rate/43.56)*(areaS/1000)))/unitS) : Math.ceil(((rate*(areaS/1000))/unitS));
    roundHundred = uOFM.includes('Acre') ? roundNum((((rate/43.56)*(treatedArea/1000))/unitS),2) : roundNum(((rate*(treatedArea/1000))/unitS),2);
  }
  //console.log('test ', test);
  
  return roundHundred; 
}
 //this function takes in the selected area's prefered unit of measure and the application products type and then will determine what the 
//initial unit of measure for the product is. This initial value can be overwritten by the user if desired. It is invoked above upon product selection
const pref = (areaUm, type)=>{ 
    
    return areaUm ==='M' && type==='Dry' ?  'LB/M':
    areaUm ==='M' && type==='Liquid' ?  'OZ/M':
    areaUm ==='Acre' && type==='Dry' ?  'LB/Acre':
    areaUm ==='Acre' && type==='Liquid' ?  'OZ/Acre':
    areaUm === '100 Gal' && type ==='Liquid' ? 'OZ/100 Gal':
    areaUm === '100 Gal' && type ==='Dry' ? 'LB/100 Gal':
     ''
}

//const calcDryFert = (numRate,rateType, nit, phos, pot) =>{
const calcDryFert = (numRate,item) =>{   
  let x = item; 
  let n = x.nVal > 0 ? x.nVal/100 : 0;
  let p = x.pVal > 0 ? x.pVal/100 : 0; 
  let k = x.kVal > 0 ? x.kVal/100 : 0; 
  n = handleRate(n, numRate, x.Unit_Area__c);
  p = handleRate(p, numRate, x.Unit_Area__c);
  k = handleRate(k, numRate, x.Unit_Area__c);
  return {n,p,k}; 
}

const compareToolDryFert = (numRate,item, unitArea) =>{   
  let x = item; 
  let n = x.N__c > 0 ? x.N__c/100 : 0;
  let p = x.K__c > 0 ? x.P__c/100 : 0; 
  let k = x.K__c > 0 ? x.K__c/100 : 0; 
  n = handleRate(n, numRate, unitArea);
  p = handleRate(p, numRate, unitArea);
  k = handleRate(k, numRate, unitArea);
  return {n,p,k}; 
}
const handleRate = (percent, rate, rateType) =>{
    let value = rateType.includes('Acre') ? (rate / 43.56)* percent : rate * percent;
    value = roundRate(value, 4)
    return value;
} 

const compareToolLiqFert = (numRate,item) =>{
  let x = item
  let n = x.N__c > 0 ? x.N__c/100 : 0;
  let p = x.P__c > 0 ? x.P__c/100 : 0;
  let k = x.K__c > 0 ? x.K__c/100 : 0;

  n = handleLRate(n, x.X1_Gallon_Weight__c, numRate);
  p = handleLRate(p, x.X1_Gallon_Weight__c, numRate);
  k = handleLRate(k, x.X1_Gallon_Weight__c, numRate);

  return {n,p,k}
}

const calcLiqFert = (numRate,item) =>{
  let x = item
  let n = x.nVal > 0 ? x.nVal/100 : 0;
  let p = x.pVal > 0 ? x.pVal/100 : 0;
  let k = x.kVal > 0 ? x.kVal/100 : 0;

  n = handleLRate(n, x.galLb, numRate);
  p = handleLRate(p, x.galLb, numRate);
  k = handleLRate(k, x.galLb, numRate);

  return {n,p,k}
}

const handleLRate = (chem, galWeight, rate) => {
    //18-3-6 1 gal weight 10.58LB want .33N/1000
    //10.58*.18= 1.9 N/1 gal
    //.33/1.9 = .17 128 * .17 = 21.76 oz to deliver .33
    let perGal = Math.abs(chem * galWeight)
    let perOz = Math.abs(perGal/128);
    let amount = Math.abs(perOz * rate);
    amount = roundRate(amount, 4);
    return amount;
  }
//sum all the fert
const sumFert = (products)=>{
  const totals = products.reduce((basket, items) => {
    //console.log(basket) //is the const first loop blank
    //console.log(items) //is the object of data you want to reduce
      for (const [keyName, valueCount] of Object.entries(items)) {
        //only get the fields we want to add ship weight add this below     
          if(keyName  ==='N__c' || keyName==='P__c' || keyName ==='K__c'){
//if the basket does not contain the key add the key and set the value to 0
            if(!basket[keyName]) {
                basket[keyName] = 0;
            }
          basket[keyName] += Number(valueCount);
          }
        }
        return basket;
  }, {});
return totals; 
}

const roundRate = (numb, places) =>{
    return +(Math.round(numb + `e+${places}`) + `e-${places}`)
}

const onLoadTotalPrice = (data)=>{
  let total= data.reduce((x, y)=>{
                return x + y.Total_Price_ap__c;
          }, 0);
      return total; 
}

      //returns a round number for later math functions
const roundNum = (value, dec)=>{
  let x = Number(Math.round(parseFloat(value+'e'+dec))+'e-'+dec); 
      return x;
}

const getAverage = (data)=>{
   return data.reduce((sum, num)=> sum+num,0)/data.lenth

}

//cost per single product. Returns per M and per Acre
const areaCostCal = (perUnit, rate, unitOfMeasure)=>{
  let d = roundNum(perUnit * rate, 2);
  console.log('d ', d)
  let perThousand = unitOfMeasure.includes('Acre') ? roundNum(d/43.56, 2): d;
  console.log('perThousand => ', perThousand)
  let perAcre = unitOfMeasure.includes('Acre') ? d : roundNum(d*43.56, 2);
  console.log('preAcre => ', perAcre)
  return {perThousand, perAcre}
}
//price per unit
const pricePerUnit = (prodPrice, uSize, prodRate,unitMeasure )=>{
 
  let pricePerContainerUnit = prodPrice/uSize;
  let isThouRate = unitMeasure.includes('Acre') ? roundNum(prodRate/43.56,4) : prodRate;
  let isAcreRate =  unitMeasure.includes('Acre') ? prodRate : roundNum(prodRate*43.56,4); 
  let perThousand = roundNum(pricePerContainerUnit * isThouRate,2); 
  let perAcre = roundNum(pricePerContainerUnit * isAcreRate,2); 
  return {perThousand, perAcre}
}


const perProduct = (prodPrice, prodSize, rate, unitOfMeasure)=>{

  let perOz = roundNum(prodPrice/prodSize, 2)
  let cost = roundNum(rate * perOz, 2)

  let perAcre = unitOfMeasure.includes('/M') ?  roundNum(cost*43.56, 2): cost;
  let perThousand = unitOfMeasure.includes('Acre') ? roundNum(cost/43.56, 2): cost;
  
  return {perAcre, perThousand}; 
}

//check how much oz or lbs needed
const totalUsed = (unitarea, area, rate, spotTreat = 100)=>{
  const teatedArea = area * (Number(spotTreat)/100);
    let totals = unitarea.includes('OZ/M') ? roundNum(rate * (teatedArea/1000),2):
                 unitarea.includes('OZ/Acre') ? roundNum(rate * (teatedArea/43560),2) :
                 unitarea.includes('LB/M') ? roundNum(rate * (teatedArea/1000),2) :
                 unitarea.includes('LB/Acre') ? roundNum(rate * (teatedArea/43560),2) :
                 1;
    return totals; 

}

//acres treated
const areaTreated = (unitSize, rate, unitMeasure) =>{
  let treated = unitMeasure.includes('/M') ? roundNum((unitSize/rate)/43.56,2) : roundNum((unitSize/rate), 2);
  return treated; 
}
//on update merge pricing together with app products
const merge = (info, levels)=>{
  console.log(levels);
  
  let merged;
  if(info){
    console.log('info ' +info);
    merged = info.map(res =>({
      ...levels.find((i)=> (i.Product2Id === res.Product__c)),
      ...res
    })
  )
    return merged; 
  }else{
    return info; 
  }
}
//Ornamental helpers below. Please name orn"Whatever the function does""

const ornAppTotal = (prod) =>{
 
  let total = prod.reduce((a, b)=>{
      return Number(a +b.Total_Price__c)
  }, 0)
  
  total = roundRate(total, 2)
  let total100 = roundRate((total/100), 2)
  return {total, total100}; 
}
//65/128=0.508 
//.508 x 135 =68.58/100 gal
//Or .6855/gallon
const ornPerProduct = (prodPrice, prodSize, rate)=>{

  let perGal = roundNum(prodPrice/prodSize, 2)
  let per100 = roundNum(perGal*rate, 2);
  let newHundred = roundNum((prodPrice/prodSize)*rate,2)
  let newGal = roundNum(newHundred/100,2)
  return {per100, perGal, newHundred, newGal}; 
}

//amount of gallons required to reach tank or spray volume size
const requiredGals = (size, rate, tankSize) =>{
      let x = roundNum((((tankSize/100)*rate)/size), 2)
      let sizeCheck = x <1 ? x= 1 : roundNum(x,2); 
      return sizeCheck;  
} 

const finishedGals = (size, rate) => roundNum(((size/rate) * 100), 2)

const lowVolume = (rate, productSize, sprayVol, cost)=>{
  let costPerOz = (cost/productSize);
  let rateInfo = (rate/100) *sprayVol
  //treats
  let treats = roundNum((productSize /rateInfo)/43.56,2)
  
  //cost per 1000
  let costperThousand = roundNum(costPerOz * rateInfo,2); 
  let costPerAcre = roundNum(costperThousand * 43.56,2);
  return{
      singleThousand:costperThousand,
      singleAcre: costPerAcre,
      acresTreated: treats
  }
}
const lvUnits = (areaSize, sprayVol, prodSize, prodRate, treatPercent = 100) => {
    // Calculate treated square footage
    const treatedArea = areaSize * (Number(treatPercent) / 100);

    // Convert square footage to units of 1,000 sq ft
    const areaS = treatedArea / 1000;

    // Product required per 1,000 sq ft
    // sprayVol = gallons of finished spray per M
    // prodRate = ounces of product per 100 gallons
    const finishedRate = sprayVol * (prodRate / 100);

    // Calculate total product containers required
    const unitsNeeded = (finishedRate * areaS) / prodSize;

    return roundNum(unitsNeeded, 2);
};

const between = (value, min, max)=> value>= min && value<=max

const triggerPest = (value, rules)=>{
  let initText = 'notFound';
  let initCSS = 'hide'
  for(let i=0; i<rules.length; i++){
    if(between(value, rules[i].min, rules[i].max)){
      initText = rules[i].res
      initCSS = rules[i].class
      break
    }
  }
  return {
    text:initText,
    css: initCSS
  }
}

const evalWeed = (now32, now50, plus30_32, plus30_50, ruleSets) => {
  const soon = [];

  for (const set of ruleSets) {
    const now = set.base === 32 ? now32 : now50;
    const future = set.base === 32 ? plus30_32 : plus30_50;

    for (const r of set.rules ?? []) {
      const activeNow = now >= r.min && now <= r.max;
      const entersBy30 = now < r.min && future >= r.min; // crosses start within 30 days

      if (activeNow || entersBy30) {
        soon.push({
          // unique key per rule band so LWC for:each doesn't collide
          key: `${set.key}_${r.min}_${r.max}`,

          ruleKey: set.key,
          label: set.label,
          base: set.base,

          now,
          future,

          min: r.min,
          max: r.max,

          // ✅ correct property names
          message: r.message,
          className: activeNow ? r.className : 'upcoming',

          status: activeNow ? 'active' : 'within_30_days',
          startsIn: activeNow ? 0 : Math.round(r.min - now)
        });
      }
    }
  }

  soon.sort((a, b) => a.startsIn - b.startsIn);
  return soon;
};
const getMonth = (x)=>{
  let month
  switch(x){
    case 1:
      month = 'January';
      break;
    case 2:
      month = 'Feb';
      break;
    case 3:
      month = 'March';
      break;
    case 4:
      month = 'April';
      break;
    case 5:
      month = 'May';
      break;
    case 6:
      month = 'June';
      break;
    case 7:
      month = 'July';
      break;
    case 8:
      month = 'August';
      break;
    case 9:
      month = 'September';
      break;
    case 10:
      month = 'October';
      break;
    case 11:
      month = 'November';
      break;
    case 12:
      month = 'December';
      break;
      default:
        console.log(`Sorry, didnt find month`);

    return month; 
  }
}



// Calculate pounds of active ingredient per treated M and acre.
// aiPerLB is already a fraction (0.38% is 0.0038), not a percentage.
// Options allow callers to pass their actual component field names explicitly.
const calculateChemicalRates = (product, options = {}) => {
  const loads = product?.chemicalLoads;
  if (!Array.isArray(loads)) return [];

  const numeric = value => {
    if (value == null || (typeof value !== 'number' && typeof value !== 'string')
        || String(value).trim() === '') return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  };

  const rate = numeric(options.rate ?? product.Rate2__c);
  const unit = String(options.unitArea ?? product.Unit_Area__c ?? '').trim();
  const type = String(options.productType ?? product.Product_Type__c ?? '').trim().toLowerCase();
  const galWeight = numeric(options.galWeight ?? product.galLb ?? product.galWeight);
  const sprayVol = numeric(options.sprayVol);
  let productLbPerM = null;
  let productGalPerM = null;
  let reason = null;

  // OZ is weight for dry products and fluid ounces for liquids.
  const ouncesToLb = oz => {
    if (type === 'dry') return oz / 16;
    if (type === 'liquid') {
      // Volume-based AE does not require a formulation density.
      productGalPerM = oz / 128;
      if (galWeight > 0) return oz * galWeight / 128;
    }
    return null;
  };

  if (rate === null) {
    reason = 'Missing or invalid rate';
  } else {
    switch (unit) {
      case 'LB/M':
        productLbPerM = rate;
        break;
      case 'LB/Acre':
        productLbPerM = rate / 43.56;
        break;
      case 'OZ/M':
        productLbPerM = ouncesToLb(rate);
        break;
      case 'OZ/Acre':
        productLbPerM = ouncesToLb(rate / 43.56);
        break;
      case '100 Gal': // Existing low-volume helper uses ounces per 100 gallons.
      case 'OZ/100 Gal':
      case 'LB/100 Gal':
        if (!(sprayVol > 0)) {
          reason = 'Missing or invalid gallons per M';
        } else {
          const amountPerM = (rate / 100) * sprayVol;
          productLbPerM = unit === 'LB/100 Gal' ? amountPerM : ouncesToLb(amountPerM);
        }
        break;
      default:
        reason = 'Unsupported unit area';
    }
  }

  if (productLbPerM === null && !reason) {
    reason = 'Missing product type or liquid gallon weight';
  }

  return loads.map(chem => {
    const aiPerLB = numeric(chem?.aiPerLB);
    const valid = productLbPerM !== null && aiPerLB !== null && aiPerLB <= 1
      && Boolean(chem?.chemicalId);
    const aiPerM = valid ? productLbPerM * aiPerLB : null;
    const aiPerAcre = valid ? aiPerM * 43.56 : null;
    const calculationValid = valid && Number.isFinite(aiPerM) && Number.isFinite(aiPerAcre);
    const aiError = calculationValid ? null : (reason ||
      (!chem?.chemicalId ? 'Missing chemical ID' : 'Missing or invalid aiPerLB or calculated amount'));

    // Preserve AI independently; never write acid weight into AI fields.
    const measurementBasis = String(chem?.measurementBasis ?? '').trim().toUpperCase() || 'AI';
    const hasValue = value => value != null && String(value).trim() !== '';
    const aeRequested = measurementBasis === 'AE' ||
      hasValue(chem?.aePerLB) || hasValue(chem?.aePerGallon) || hasValue(chem?.acidEquivalent);
    const aePerLB = numeric(chem?.aePerLB);
    const aePerGallon = numeric(chem?.aePerGallon);
    let aePerM = null;
    let aeCalculationError = null;
    let aeCalculationMethod = null;

    if (aeRequested) {
      if (!chem?.chemicalId) {
        aeCalculationError = 'Missing chemical ID';
      } else if (type === 'liquid' && productGalPerM !== null && hasValue(chem?.aePerGallon)) {
        // Prefer label-declared pounds per gallon for volume-based rates.
        if (aePerGallon > 0) {
          aePerM = productGalPerM * aePerGallon;
          aeCalculationMethod = 'AE_PER_GALLON';
        } else aeCalculationError = 'Missing or invalid AE per gallon';
      } else if (productLbPerM !== null && aePerLB > 0 && aePerLB <= 1) {
        // Dry products, mass-based rates, or liquids without declared AE/gal.
        aePerM = productLbPerM * aePerLB;
        aeCalculationMethod = 'AE_PER_LB';
      } else if (type === 'liquid' && productLbPerM !== null && galWeight > 0 && aePerGallon > 0) {
        aePerM = productLbPerM / galWeight * aePerGallon;
        aeCalculationMethod = 'AE_PER_GALLON';
      } else {
        aeCalculationError = reason || 'Missing or invalid acid equivalent concentration';
      }
    }

    const aePerAcre = aePerM === null ? null : aePerM * 43.56;
    const aeCalculationValid = aePerM !== null &&
      Number.isFinite(aePerM) && Number.isFinite(aePerAcre);
    if (aeRequested && !aeCalculationValid && !aeCalculationError) {
      aeCalculationError = 'Invalid calculated acid equivalent amount';
    }
    const reportingCalculationValid = measurementBasis === 'AE' ? aeCalculationValid :
      measurementBasis === 'AI' && calculationValid;

    return {
      ...chem,
      measurementBasis,
      aiPerM: calculationValid ? aiPerM : null,
      aiPerAcre: calculationValid ? aiPerAcre : null,
      calculationValid, // Existing AI-only validity contract, preserved.
      calculationError: aiError,
      aePerM: aeCalculationValid ? aePerM : null,
      aePerAcre: aeCalculationValid ? aePerAcre : null,
      aeCalculationValid,
      aeCalculationError,
      aeCalculationMethod: aeCalculationValid ? aeCalculationMethod : null,
      reportingCalculationValid,
      reportingPerAcre: reportingCalculationValid ?
        (measurementBasis === 'AE' ? aePerAcre : aiPerAcre) : null
    };
  });
};

// Flatten the calculated chemical array into App_Product__c snapshot fields.
// Empty slots are cleared explicitly; an invalid calculation is not a zero rate.
// Flatten the calculated chemical array into App_Product__c snapshot fields.
// Empty slots are cleared explicitly; an invalid calculation is not a zero rate.
const mapChemicalFields = (chemicalLoads = []) => {
    const fieldMap = [
        [
            'A_I_Chemical__c',
            'A_I_Name__c',
            'A_I_lbs_acre__c',
            'A_E_lbs_acre__c',
            'Measurement_Basis__c'
        ],
        [
            'Second_A_I_Chemical__c',
            'Second_A_I__c',
            'Second_A_I_lbs_acre__c',
            'Second_A_E_lbs_acre__c',
            'Second_Measurement_Basis__c'
        ],
        [
            'Third_A_I_Chemical__c',
            'Third_A_I__c',
            'Third_A_I_lbs_acre__c',
            'Third_A_E_lbs_acre__c',
            'Third_Measurement_Basis__c'
        ],
        [
            'Fourth_A_I_Chemical__c',
            'Fourth_A_I__c',
            'Fourth_A_I_lbs_acre__c',
            'Fourth_A_E_lbs_acre__c',
            'Fourth_Measurement_Basis__c'
        ]
    ];

    return Object.fromEntries(
        fieldMap.flatMap(
            ([idField, nameField, aiField, aeField, basisField], index) => {

                const chem = chemicalLoads?.[index];

                const basis = chem?.measurementBasis || 'AI';

                return [
                    [idField, chem?.chemicalId ?? null],

                    [nameField, chem?.chemicalName ?? null],

                    [aiField, chem?.calculationValid === true &&
                        Number.isFinite(chem.aiPerAcre) &&
                        chem.aiPerAcre >= 0
                        ? chem.aiPerAcre : null],

                    [aeField, chem?.aeCalculationValid === true &&
                        Number.isFinite(chem.aePerAcre) &&
                        chem.aePerAcre >= 0
                        ? chem.aePerAcre : null],

                    [basisField, chem?.chemicalId &&
                        (basis === 'AI' || basis === 'AE')
                        ? basis : null]
                ];
            }
        )
    );
};

export{hold,
      mapChemicalFields,
      calculateChemicalRates, 
      appTotal, 
      alreadyAdded, 
      pref, 
      calcDryFert, 
      calcLiqFert,
      compareToolLiqFert,
      compareToolDryFert, 
      sumFert,
      unitsRequired, 
      roundRate, 
      onLoadTotalPrice, 
      roundNum,
      getAverage, 
      pricePerUnit,
      perProduct,
      ornPerProduct, 
      merge,
      areaTreated,
      ornAppTotal,
      requiredGals, 
      finishedGals,
      totalUsed,
      lowVolume,
      lvUnits,
      triggerPest,
      evalWeed, 
      getMonth
    }