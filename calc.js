/* ============================================================
   calc.js — نواة الحساب النقية لحاسبة تكلفة الكيك
   لا تلمس DOM ولا تخزين. كل دالة ترجع { ok:true, ... }
   أو { ok:false, reason:"سبب عربي" } بدل NaN أو Infinity.
   ============================================================ */
(function (global) {
    'use strict';

    /* ---------- ١) تطبيع الأرقام العربية-الهندية ---------- */
    var DIGIT_MAP = {
        '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
        '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
        '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
        '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9'
    };

    function normalizeDigits(input) {
        if (input === null || input === undefined) return '';
        var s = String(input);
        var out = '';
        for (var i = 0; i < s.length; i++) {
            var ch = s.charAt(i);
            if (DIGIT_MAP[ch] !== undefined) out += DIGIT_MAP[ch];
            else if (ch === '٫' || ch === '٬') out += (ch === '٫' ? '.' : '');
            else out += ch;
        }
        // فاصلة: عشرية إن كانت وحدها، وآلاف إن وُجدت مع نقطة عشرية
        var hasDot = out.indexOf('.') !== -1;
        if (hasDot) out = out.replace(/,/g, '');
        else out = out.replace(/,/g, '.');
        return out.replace(/\s|٬/g, '').replace(/[^\d.\-]/g, '');
    }

    function parseNumber(input) {
        var s = normalizeDigits(input);
        if (s === '' || s === '-' || s === '.') return { ok: false, reason: 'أدخل رقماً' };
        var v = parseFloat(s);
        if (!isFinite(v)) return { ok: false, reason: 'الرقم غير مفهوم' };
        return { ok: true, value: v };
    }

    /* ---------- ٢) الوحدات والأساس ---------- */
    // الأساس: الوزن بالجرام، السوائل بالمل، القطع بالحبة
    var PACK_UNITS = { 'كجم': 1000, 'جم': 1, 'لتر': 1000, 'مل': 1, 'حبة': 1 };

    var KIND_OF_PACK_UNIT = { 'كجم': 'weight', 'جم': 'weight', 'لتر': 'volume', 'مل': 'volume', 'حبة': 'count' };

    var UNITS_BY_KIND = {
        weight: ['كباية', 'ملعقة كبيرة', 'ملعقة صغيرة', 'جم'],
        volume: ['كباية', 'ملعقة كبيرة', 'ملعقة صغيرة', 'مل'],
        count: ['حبة']
    };

    var BASE_LABEL = { weight: 'جم', volume: 'مل', count: 'حبة' };

    function kindOfUnit(unit) { return KIND_OF_PACK_UNIT[unit] || null; }

    function packBaseQty(pack) {
        if (!pack) return { ok: false, reason: 'العبوة غير محددة' };
        var factor = PACK_UNITS[pack.unit];
        if (!factor) return { ok: false, reason: 'وحدة العبوة غير معروفة' };
        var q = parseNumber(pack.qty);
        if (!q.ok) return { ok: false, reason: 'كمية العبوة: ' + q.reason };
        if (q.value <= 0) return { ok: false, reason: 'كمية العبوة لازم تكون أكبر من صفر' };
        return { ok: true, value: q.value * factor };
    }

    /* ---------- ٣) سعر الأساس والمعايرة ---------- */
    // المعايرة: العدّ (كم كباية في الكيلو/اللتر) هو المصدر، ووزن الكباية مشتق منه.
    // cupsPerKilo = عدد الكبايات في ١٠٠٠ جم أو ١٠٠٠ مل (سؤال: كيلو الدقيق بيعمل كم كباية؟)
    function calibration(material) {
        var base = packBaseQty(material.pack);
        if (!base.ok) return base;
        var baseQty = base.value;
        var kind = material.kind;

        if (kind === 'count') {
            return { ok: true, cupsPerPack: null, perCup: null, cupsPerKilo: null, calibrated: false };
        }

        var cupsK = parseNumber(material.calib && material.calib.cupsPerKilo);
        var perCup = parseNumber(material.calib && material.calib.perCup);
        var mode = (material.calib && material.calib.mode) || 'yield';

        var resolvedCupsK, resolvedPerCup, warning = null;

        if (mode === 'yield') {
            if (!cupsK.ok) return { ok: false, reason: 'عدد الكبايات في الكيلو/اللتر مطلوب للمعايرة' };
            if (cupsK.value <= 0) return { ok: false, reason: 'عدد الكبايات لازم يكون أكبر من صفر' };
            resolvedCupsK = cupsK.value;
            resolvedPerCup = 1000 / resolvedCupsK;
            if (perCup.ok && perCup.value > 0) {
                var diff = Math.abs(perCup.value - resolvedPerCup) / resolvedPerCup;
                if (diff > 0.02) {
                    warning = 'المعايرة متعارضة: الكباية المحسوبة ' + round1(resolvedPerCup) +
                        ' بدل ' + round1(perCup.value) + ' (' + round1(diff * 100) + '% فرق)';
                }
            }
        } else {
            if (!perCup.ok) return { ok: false, reason: 'وزن الكباية مطلوب للمعايرة' };
            if (perCup.value <= 0) return { ok: false, reason: 'وزن الكباية لازم يكون أكبر من صفر' };
            resolvedPerCup = perCup.value;
            resolvedCupsK = 1000 / resolvedPerCup;
            if (cupsK.ok && cupsK.value > 0) {
                var diff2 = Math.abs(cupsK.value - resolvedCupsK) / resolvedCupsK;
                if (diff2 > 0.02) {
                    warning = 'المعايرة متعارضة: عدد الكبايات المحسوب ' + round1(resolvedCupsK) +
                        ' بدل ' + round1(cupsK.value) + ' (' + round1(diff2 * 100) + '% فرق)';
                }
            }
        }

        return {
            ok: true,
            cupsPerKilo: resolvedCupsK,
            cupsPerPack: resolvedCupsK * baseQty / 1000,
            perCup: resolvedPerCup,
            calibrated: !!(material.calib && material.calib.calibratedAt),
            warning: warning
        };
    }

    function round1(v) { return Math.round(v * 10) / 10; }
    function round2(v) { return Math.round(v * 100) / 100; }

    function spoonBase(material) {
        var s = parseNumber(material.spoonBase);
        if (s.ok && s.value > 0) return { ok: true, value: s.value };
        // افتراضي حسب النوع، موسوم تقديري
        var fallback = material.kind === 'volume' ? 15 : 8;
        return { ok: true, value: fallback, estimated: true };
    }

    // سعر وحدة الأساس (جرام / مل / حبة)
    function pricePerBase(material) {
        var base = packBaseQty(material.pack);
        if (!base.ok) return base;
        var price = parseNumber(material.pack.price);
        if (!price.ok) return { ok: false, reason: 'سعر العبوة غير مدخل' };
        if (price.value < 0) return { ok: false, reason: 'السعر ما يكون سالب' };
        if (price.value === 0) return { ok: false, reason: 'سعر العبوة صفر — حدّثي السعر' };
        return { ok: true, value: price.value / base.value, baseQty: base.value };
    }

    // جدول أسعار المادة كما تعرضه الواجهة
    function materialPrices(material) {
        var ppb = pricePerBase(material);
        if (!ppb.ok) return { ok: false, reason: ppb.reason };
        var calib = calibration(material);
        var sp = spoonBase(material);
        var out = {
            ok: true,
            pricePerBase: ppb.value,
            baseQty: ppb.baseQty,
            pricePerGram: material.kind === 'weight' ? ppb.value : null,
            pricePerMl: material.kind === 'volume' ? ppb.value : null,
            pricePerPiece: material.kind === 'count' ? ppb.value : null,
            spoonPrice: sp.value * ppb.value,
            spoonBase: sp.value,
            spoonEstimated: !!sp.estimated,
            tspPrice: (sp.value / 3) * ppb.value,
            cupPrice: null,
            cupsPerPack: null,
            cupsPerKilo: null,
            perCup: null,
            calibrated: false,
            estimated: !(material.calib && material.calib.calibratedAt),
            warning: null
        };
        if (calib.ok && material.kind !== 'count') {
            out.cupPrice = calib.perCup * ppb.value;
            out.cupsPerPack = calib.cupsPerPack;
            out.cupsPerKilo = calib.cupsPerKilo;
            out.perCup = calib.perCup;
            out.calibrated = calib.calibrated;
            out.warning = calib.warning;
        } else if (!calib.ok && material.kind !== 'count') {
            out.calibrationError = calib.reason;
        }
        return out;
    }

    /* ---------- ٤) تكلفة سطر في وصفة ---------- */
    function lineCost(material, qtyInput, unit) {
        if (!material) return { ok: false, reason: 'المادة غير موجودة' };
        if (material.archived) return { ok: false, reason: 'المادة مؤرشفة' };
        var qty = parseNumber(qtyInput);
        if (!qty.ok) return { ok: false, reason: qty.reason };
        if (qty.value < 0) return { ok: false, reason: 'الكمية ما تكون سالبة' };
        if (qty.value === 0) return { ok: true, cost: 0, baseQty: 0 };

        var allowed = UNITS_BY_KIND[material.kind] || [];
        if (allowed.indexOf(unit) === -1) {
            return { ok: false, reason: 'الوحدة «' + unit + '» ما تناسب ' + material.name };
        }

        var ppb = pricePerBase(material);
        if (!ppb.ok) return { ok: false, reason: material.name + ': ' + ppb.reason };

        var perUnitBase;
        if (unit === 'كباية') {
            var calib = calibration(material);
            if (!calib.ok) return { ok: false, reason: material.name + ': ' + calib.reason };
            perUnitBase = calib.perCup;
        } else if (unit === 'ملعقة كبيرة') {
            perUnitBase = spoonBase(material).value;
        } else if (unit === 'ملعقة صغيرة') {
            perUnitBase = spoonBase(material).value / 3;
        } else {
            perUnitBase = 1; // جم / مل / حبة
        }

        var baseQty = qty.value * perUnitBase;
        return { ok: true, cost: baseQty * ppb.value, baseQty: baseQty };
    }

    function recipeCost(recipe, materialsById) {
        var lines = (recipe && recipe.lines) || [];
        var total = 0;
        var out = [];
        var errors = [];
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            var mat = materialsById[line.materialId];
            var r = lineCost(mat, line.qty, line.unit);
            var row = {
                index: i,
                materialId: line.materialId,
                name: mat ? mat.name : 'مادة محذوفة',
                qty: line.qty,
                unit: line.unit,
                ok: r.ok,
                cost: r.ok ? r.cost : null,
                baseQty: r.ok ? r.baseQty : null,
                reason: r.ok ? null : r.reason
            };
            if (r.ok) total += r.cost;
            else errors.push(row.name + ': ' + row.reason);
            out.push(row);
        }
        return { ok: errors.length === 0, total: total, lines: out, errors: errors };
    }

    function batchWeightGrams(recipe, materialsById) {
        var lines = (recipe && recipe.lines) || [];
        var g = 0;
        for (var i = 0; i < lines.length; i++) {
            var mat = materialsById[lines[i].materialId];
            if (!mat) continue;
            var r = lineCost(mat, lines[i].qty, lines[i].unit);
            if (!r.ok) continue;
            if (mat.kind === 'count') {
                // وزن الحبة الصافي (بيضة مقشرة ≈ ٤٥ جم) — يُعدّل من المادة
                var uw = parseNumber(mat.unitWeightG);
                var w = uw.ok && uw.value > 0 ? uw.value : 50;
                g += numOr(lines[i].qty, 0) * w;
            } else {
                g += r.baseQty; // المل يُعامل ١:١ مع الوزن في تقدير الكيك
            }
        }
        return g;
    }

    /* ---------- ٥) الطاقة (فرن كهربائي) ---------- */
    function energyRate(energy) {
        if (!energy) return { ok: false, reason: 'بيانات الكهرباء غير مدخلة' };
        var amount = parseNumber(energy.rechargeAmount);
        var units = parseNumber(energy.rechargeUnits);
        if (amount.ok && units.ok && amount.value > 0 && units.value > 0) {
            return { ok: true, value: amount.value / units.value, source: 'recharge' };
        }
        var manual = parseNumber(energy.rateOverride);
        if (manual.ok && manual.value > 0) {
            return { ok: true, value: manual.value, source: 'manual' };
        }
        return { ok: false, reason: 'أدخل مبلغ الشحن والوحدات (أو سعر الكيلوواط)' };
    }

    function energyCost(energy) {
        if (!energy) return { ok: false, reason: 'بيانات الكهرباء غير مدخلة' };
        var kw = parseNumber(energy.ovenKw);
        var hours = parseNumber(energy.hours);
        if (!kw.ok || kw.value <= 0) return { ok: false, reason: 'قدرة الفرن بالكيلوواط مطلوبة' };
        if (!hours.ok || hours.value < 0) return { ok: false, reason: 'ساعات الخبز مطلوبة' };
        if (hours.value === 0) return { ok: true, value: 0, note: 'بلا خبز' };
        var rate = energyRate(energy);
        if (!rate.ok) return rate;
        return { ok: true, value: kw.value * hours.value * rate.value, rate: rate.value, source: rate.source };
    }

    /* ---------- ٦) التسعير ---------- */
    function numOr(input, fallback) {
        var r = parseNumber(input);
        return r.ok ? r.value : fallback;
    }

    function roundForDisplay(value, step, floor) {
        var s = step && step > 0 ? step : 0;
        if (!s) return value;
        var rounded = Math.round(value / s) * s;
        // الأرضية: السعر المعروض ما ينزل تحت التكلفة، ويطلع لأقرب خطوة فوقها
        if (floor !== undefined && floor !== null && rounded < floor) {
            rounded = Math.ceil(floor / s) * s;
            if (rounded < floor) rounded = floor;
        }
        return rounded;
    }

    /**
     * input = {
     *   lines: [...], materialsById, scale,
     *   wastePct, failPct, packaging, delivery, energy,   // energy = {ovenKw, hours, rechargeAmount, rechargeUnits, rateOverride}
     *   laborMinutes, laborRate,
     *   profitMode: 'margin'|'markup', profitPct,
     *   pieces, rounding, bakeLossPct
     * }
     */
    function quote(input) {
        var materialsById = input.materialsById || {};
        var lines = input.lines || [];
        var scale = numOr(input.scale, 1);
        if (scale <= 0) return { ok: false, reason: 'المضاعف لازم يكون أكبر من صفر' };
        if (scale > 20) return { ok: false, reason: 'المضاعف كبير شديد — راجعي الرقم' };

        var direct = 0;
        var rows = [];
        var errors = [];
        for (var i = 0; i < lines.length; i++) {
            var mat = materialsById[lines[i].materialId];
            var r = lineCost(mat, lines[i].qty, lines[i].unit);
            if (!r.ok) { errors.push(r.reason); rows.push({ ok: false, reason: r.reason }); continue; }
            var scaledCost = r.cost * scale;
            direct += scaledCost;
            rows.push({
                ok: true,
                materialId: lines[i].materialId,
                name: mat.name,
                qty: numOr(lines[i].qty, 0) * scale,
                qtyOriginal: numOr(lines[i].qty, 0),
                unit: lines[i].unit,
                baseQty: r.baseQty * scale,
                cost: scaledCost
            });
        }
        if (errors.length) return { ok: false, reason: errors[0], errors: errors };

        var wastePct = numOr(input.wastePct, 0);
        var failPct = numOr(input.failPct, 0);
        if (wastePct < 0 || failPct < 0) return { ok: false, reason: 'النسب ما تكون سالبة' };
        if (wastePct > 100 || failPct > 100) return { ok: false, reason: 'النسبة كبيرة شديد' };

        var packaging = numOr(input.packaging, 0);
        var delivery = numOr(input.delivery, 0);
        if (packaging < 0 || delivery < 0) return { ok: false, reason: 'التكاليف ما تكون سالبة' };

        var waste = direct * wastePct / 100;
        var fail = direct * failPct / 100;

        var e = energyCost(input.energy);
        var energyValue = e.ok ? e.value : 0;
        var energyNote = e.ok ? null : e.reason;

        var minutes = numOr(input.laborMinutes, 0);
        var rate = numOr(input.laborRate, 0);
        if (minutes < 0 || rate < 0) return { ok: false, reason: 'العمالة ما تكون سالبة' };
        var labor = (minutes / 60) * rate;

        var trueCost = direct + waste + fail + packaging + delivery + labor + energyValue;

        var mode = input.profitMode === 'markup' ? 'markup' : 'margin';
        var pct = numOr(input.profitPct, 0);
        if (mode === 'margin' && pct >= 100) return { ok: false, reason: 'الهامش لازم يكون أقل من ١٠٠٪' };

        var selling = mode === 'margin'
            ? trueCost / (1 - pct / 100)
            : trueCost * (1 + pct / 100);

        if (selling < 0) return { ok: false, reason: 'السعر سالب — راجعي النسبة' };
        if (selling < trueCost) return { ok: false, reason: 'السعر أقل من التكلفة — خسارة' };

        var profit = selling - trueCost;
        var marginActual = selling > 0 ? (profit / selling) * 100 : 0;
        var markupActual = trueCost > 0 ? (profit / trueCost) * 100 : 0;
        var profitPerHour = minutes > 0 ? profit / (minutes / 60) : null;

        var pieces = numOr(input.pieces, 0);
        var perPiece = pieces > 0 ? selling / pieces : null;
        var pieceProfit = pieces > 0 ? profit / pieces : null;

        var rawWeight = batchWeightGrams({ lines: lines }, materialsById) * scale;
        var bakeLoss = numOr(input.bakeLossPct, 10);
        var finalWeight = rawWeight * (1 - Math.min(Math.max(bakeLoss, 0), 90) / 100);
        var pricePerKg = finalWeight > 0 ? selling / (finalWeight / 1000) : null;

        var rounding = numOr(input.rounding, 0);
        var display = roundForDisplay(selling, rounding, trueCost);
        if (display < trueCost) display = trueCost;

        return {
            ok: true,
            scale: scale,
            directCost: direct,
            waste: waste,
            fail: fail,
            packaging: packaging,
            delivery: delivery,
            labor: labor,
            laborMinutes: minutes,
            energy: energyValue,
            energyNote: energyNote,
            trueCost: trueCost,
            selling: selling,
            profit: profit,
            mode: mode,
            profitPct: pct,
            marginActual: marginActual,
            markupActual: markupActual,
            profitPerHour: profitPerHour,
            perPiece: perPiece,
            pieceProfit: pieceProfit,
            pieces: pieces,
            rawWeight: rawWeight,
            finalWeight: finalWeight,
            pricePerKg: pricePerKg,
            displayPrice: display,
            rows: rows
        };
    }

    /* ---------- ٧) مساعدات ---------- */
    function materialInUse(materialId, recipes) {
        var used = [];
        for (var i = 0; i < (recipes || []).length; i++) {
            var lines = recipes[i].lines || [];
            for (var j = 0; j < lines.length; j++) {
                if (lines[j].materialId === materialId) { used.push(recipes[i]); break; }
            }
        }
        return used;
    }

    function staleDays(priceUpdatedAt, now) {
        if (!priceUpdatedAt) return null;
        var t = Date.parse(priceUpdatedAt);
        if (!isFinite(t)) return null;
        var diff = (now || Date.now()) - t;
        return Math.floor(diff / 86400000);
    }

    var Calc = {
        normalizeDigits: normalizeDigits,
        parseNumber: parseNumber,
        packBaseQty: packBaseQty,
        kindOfUnit: kindOfUnit,
        PACK_UNITS: PACK_UNITS,
        UNITS_BY_KIND: UNITS_BY_KIND,
        BASE_LABEL: BASE_LABEL,
        calibration: calibration,
        pricePerBase: pricePerBase,
        materialPrices: materialPrices,
        lineCost: lineCost,
        recipeCost: recipeCost,
        batchWeightGrams: batchWeightGrams,
        energyRate: energyRate,
        energyCost: energyCost,
        quote: quote,
        roundForDisplay: roundForDisplay,
        materialInUse: materialInUse,
        staleDays: staleDays,
        round2: round2
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = Calc;
    global.Calc = Calc;
})(typeof window !== 'undefined' ? window : this);
