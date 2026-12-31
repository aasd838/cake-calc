/* ============================================================
   store.js — البيانات، البذور، التخزين، الترحيل، التصدير/الاستيراد
   ============================================================ */
(function (global) {
    'use strict';

    var SCHEMA_VERSION = 1;
    var STORAGE_KEY = 'cakecalc.state.v1';
    var memoryStore = null;      // بديل لو المتصفح منع التخزين
    var storageMode = 'local';   // local | memory

    function uid(prefix) {
        return (prefix || 'id') + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
    }

    function todayISO() { return new Date().toISOString(); }

    /* ---------------- البذور ---------------- */
    var SEED_DATE = '2026-12-31T09:00:00.000Z';

    function seedMaterials() {
        // [الاسم, النوع, وصف العبوة, الكمية, الوحدة, كباية/كيلو, وزن الملعقة, سعر العبوة, مصدر السعر, وزن الحبة]
        var rows = [
            ['دقيق أبيض', 'weight', 'جوال ٥٠ كجم', 50, 'كجم', 8, 8, '550000', 'user', null],
            ['سكر أبيض', 'weight', 'جوال ٥٠ كجم', 50, 'كجم', 5, 12.5, '540000', 'user', null],
            ['زيت طعام', 'volume', 'جركانة ١٧ لتر', 17, 'لتر', 4.17, 15, '425000', 'approx', null],
            ['بيض', 'count', 'طبق ٣٠ حبة', 30, 'حبة', null, null, '45000', 'user', 45],
            ['حليب سائل', 'volume', 'عبوة ١ لتر', 1, 'لتر', 4.17, 15, '', 'none', null],
            ['حليب بودرة', 'weight', 'عبوة ١ كجم', 1, 'كجم', 8, 8, '59741', 'user', null],
            ['كاكاو بودرة', 'weight', 'عبوة ١ كجم', 1, 'كجم', 10, 5, '', 'none', null],
            ['باكنج باودر', 'weight', 'علبة ١ كجم', 1, 'كجم', 6, 12, '133000', 'user', null],
            ['فانيليا', 'volume', 'عبوة ١٠٠ مل', 100, 'مل', 4.17, 15, '30000', 'approx', null],
            ['ملح', 'weight', 'عبوة ١ كجم', 1, 'كجم', 5, 18, '5794', 'user', null],
            ['سكر بودرة', 'weight', 'عبوة ١ كجم', 1, 'كجم', 4, 10, '', 'none', null],
            ['كريمة خفاقة', 'volume', 'عبوة ١ لتر', 1, 'لتر', 4.17, 15, '', 'none', null],
            ['شوكولاتة', 'weight', 'عبوة ١ كجم', 1, 'كجم', 10, 15, '', 'none', null],
            ['جبن كريمي', 'weight', 'عبوة ١ كجم', 1, 'كجم', 4.2, 15, '', 'none', null],
            ['جيلاتين', 'weight', 'عبوة ١٠٠ جم', 100, 'جم', 10, 10, '', 'none', null],
            ['زبدة / سمن', 'weight', 'عبوة ١ كجم', 1, 'كجم', 4.5, 14, '', 'none', null]
        ];
        return rows.map(function (r, i) {
            return {
                id: 'm' + (i + 1),
                name: r[0],
                kind: r[1],
                pack: { label: r[2], price: r[7], qty: String(r[3]), unit: r[4] },
                calib: {
                    mode: 'yield',
                    cupsPerKilo: r[5] === null ? null : String(r[5]),
                    perCup: null,
                    calibratedAt: null
                },
                spoonBase: r[6] === null ? null : String(r[6]),
                unitWeightG: r[9] === null ? null : String(r[9]),
                priceUpdatedAt: r[7] ? SEED_DATE : null,
                priceSource: r[8],
                priceHistory: r[7] ? [{ at: SEED_DATE, price: Number(r[7]) }] : [],
                archived: false
            };
        });
    }

    // وصفة المثال = المثال المحسوب المعتمد (كيكة فانيليا): تتحقق منها اختبارات القبول
    function seedRecipes() {
        return [
            {
                id: 'r1',
                name: 'كيكة فانيليا',
                isExample: true,
                exampleNote: 'مثال — عدّله أو امسحه',
                panCm: 24,
                pieces: 12,
                lines: [
                    { materialId: 'm1', qty: '4', unit: 'كباية' },
                    { materialId: 'm2', qty: '2', unit: 'كباية' },
                    { materialId: 'm3', qty: '200', unit: 'مل' },
                    { materialId: 'm4', qty: '4', unit: 'حبة' },
                    { materialId: 'm8', qty: '16', unit: 'جم' },
                    { materialId: 'm9', qty: '5', unit: 'مل' },
                    { materialId: 'm6', qty: '20', unit: 'جم' },
                    { materialId: 'm10', qty: '1', unit: 'جم' }
                ]
            }
        ];
    }

    function defaultSettings() {
        return {
            currency: 'ج.س',
            wastePct: '5',
            failPct: '5',
            bakeLossPct: '10',
            rounding: 500,
            laborMinutes: '120',
            laborRate: '3375',
            packaging: '5000',
            delivery: '',
            profitMode: 'margin',
            profitPct: '30',
            energy: { ovenKw: '2', hours: '0.75', rechargeAmount: '', rechargeUnits: '', rateOverride: '100' },
            lastExportAt: null,
            onboardingDone: false,
            priceWarnDays: 14
        };
    }

    function seedState() {
        return {
            schemaVersion: SCHEMA_VERSION,
            settings: defaultSettings(),
            materials: seedMaterials(),
            recipes: seedRecipes(),
            quotes: [],
            createdAt: todayISO()
        };
    }

    /* ---------------- الترحيل والتحقق ---------------- */
    function num(v, fallback) { return v === undefined || v === null ? fallback : v; }

    function migrate(raw) {
        if (!raw || typeof raw !== 'object') return { ok: false, reason: 'الملف فاضي أو مش JSON' };
        var data = JSON.parse(JSON.stringify(raw));
        var from = typeof data.schemaVersion === 'number' ? data.schemaVersion : 0;

        // v0: النسخة القديمة كانت packPrice/packQty/cupsPerPack مباشرة
        if (from < 1) {
            if (Array.isArray(data.materials)) {
                data.materials = data.materials.map(function (m, i) {
                    var kind = m.kind || (m.packUnit === 'لتر' || m.packUnit === 'مل' ? 'volume' : 'weight');
                    var pack = m.pack || {
                        label: m.packLabel || '',
                        price: num(m.packPrice, ''),
                        qty: num(m.packQty, '1'),
                        unit: m.packUnit || (kind === 'volume' ? 'لتر' : 'كجم')
                    };
                    var cupsPerKilo = m.calib && m.calib.cupsPerKilo;
                    if (cupsPerKilo === undefined || cupsPerKilo === null) {
                        var cpp = m.cupsPerPack || (m.calib && m.calib.cupsPerPack);
                        var factor = pack.unit === 'كجم' || pack.unit === 'لتر' ? 1000 : 1;
                        cupsPerKilo = cpp ? (parseFloat(cpp) * factor / (parseFloat(pack.qty) * factor || 1)) : null;
                    }
                    return {
                        id: m.id || ('m' + (i + 1)),
                        name: m.name || 'مادة',
                        kind: kind,
                        pack: pack,
                        calib: {
                            mode: 'yield',
                            cupsPerKilo: cupsPerKilo === null ? null : String(cupsPerKilo),
                            perCup: m.calib && m.calib.perCup ? String(m.calib.perCup) : null,
                            calibratedAt: (m.calib && m.calib.calibratedAt) || null
                        },
                        spoonBase: m.spoonBase ? String(m.spoonBase) : null,
                        unitWeightG: m.unitWeightG ? String(m.unitWeightG) : null,
                        priceUpdatedAt: m.priceUpdatedAt || null,
                        priceHistory: m.priceHistory || [],
                        archived: !!m.archived
                    };
                });
            }
            data.schemaVersion = 1;
        }

        if (!Array.isArray(data.materials)) return { ok: false, reason: 'الملف ما فيه مواد خام' };
        if (!Array.isArray(data.recipes)) data.recipes = [];
        if (!Array.isArray(data.quotes)) data.quotes = [];

        var defs = defaultSettings();
        data.settings = Object.assign({}, defs, data.settings || {});
        data.settings.energy = Object.assign({}, defs.energy, (data.settings || {}).energy || {});

        // تنظيف المواد
        var ids = {};
        data.materials = data.materials.filter(function (m) {
            return m && typeof m === 'object' && m.name;
        }).map(function (m, i) {
            if (!m.id || ids[m.id]) m.id = 'm' + Date.now().toString(36) + i;
            ids[m.id] = true;
            m.pack = Object.assign({ label: '', price: '', qty: '1', unit: 'كجم' }, m.pack || {});
            m.calib = Object.assign({ mode: 'yield', cupsPerKilo: null, perCup: null, calibratedAt: null }, m.calib || {});
            if (!m.kind) m.kind = 'weight';
            return m;
        });

        // تنظيف الوصفات: احذف السطور اليتيمة وأشر لمواد مؤرشفة
        data.recipes = data.recipes.map(function (r, i) {
            if (!r.id) r.id = 'r' + Date.now().toString(36) + i;
            r.name = r.name || ('وصفة ' + (i + 1));
            r.lines = (Array.isArray(r.lines) ? r.lines : []).filter(function (l) {
                return l && ids[l.materialId];
            }).map(function (l) {
                return { materialId: l.materialId, qty: String(l.qty === undefined ? '' : l.qty), unit: l.unit || 'كباية' };
            });
            r.pieces = r.pieces === undefined ? 0 : r.pieces;
            r.panCm = r.panCm === undefined ? 20 : r.panCm;
            return r;
        });

        return { ok: true, state: data, migratedFrom: from };
    }

    /* ---------------- التخزين ---------------- */
    function load() {
        var raw = null;
        try {
            raw = global.localStorage.getItem(STORAGE_KEY);
            storageMode = 'local';
        } catch (e) {
            storageMode = 'memory';
        }
        if (!raw) {
            if (memoryStore) return { ok: true, state: memoryStore, fresh: true, mode: 'memory' };
            return { ok: true, state: seedState(), fresh: true, mode: storageMode };
        }
        var parsed;
        try { parsed = JSON.parse(raw); } catch (e) {
            return { ok: false, reason: 'البيانات المحفوظة تالفة', state: seedState(), mode: storageMode };
        }
        var m = migrate(parsed);
        if (!m.ok) return { ok: false, reason: m.reason, state: seedState(), mode: storageMode };
        return { ok: true, state: m.state, migratedFrom: m.migratedFrom, mode: storageMode };
    }

    function save(state) {
        memoryStore = state;
        try {
            global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
            storageMode = 'local';
            return { ok: true, mode: 'local' };
        } catch (e) {
            storageMode = 'memory';
            return { ok: false, mode: 'memory', reason: 'المتصفح منع الحفظ الدائم — صدّري نسخة احتياطية' };
        }
    }

    function requestPersist() {
        try {
            if (global.navigator && global.navigator.storage && global.navigator.storage.persist) {
                return global.navigator.storage.persist().catch(function () { return false; });
            }
        } catch (e) { /* تجاهل */ }
        return Promise.resolve(false);
    }

    function exportPayload(state) {
        return JSON.stringify({
            app: 'cake-calc',
            schemaVersion: SCHEMA_VERSION,
            exportedAt: todayISO(),
            state: state
        }, null, 2);
    }

    function importPayload(text) {
        var parsed;
        try { parsed = JSON.parse(text); } catch (e) {
            return { ok: false, reason: 'الملف مش JSON صالح — ما تم أي تغيير' };
        }
        var candidate = parsed && parsed.state ? parsed.state : parsed;
        if (parsed && parsed.app && parsed.app !== 'cake-calc') {
            return { ok: false, reason: 'الملف مش نسخة احتياطية للحاسبة' };
        }
        var m = migrate(candidate);
        if (!m.ok) return { ok: false, reason: m.reason };
        return { ok: true, state: m.state, exportedAt: parsed && parsed.exportedAt ? parsed.exportedAt : null };
    }

    function stats(state) {
        var priced = 0, missing = 0, stale = 0, now = Date.now();
        (state.materials || []).forEach(function (m) {
            if (m.archived) return;
            var p = parseFloat(String(m.pack.price || '').replace(/[^\d.\-]/g, ''));
            if (!isFinite(p) || p <= 0) { missing++; return; }
            priced++;
            var t = m.priceUpdatedAt ? Date.parse(m.priceUpdatedAt) : NaN;
            if (!isFinite(t) || (now - t) / 86400000 > (state.settings.priceWarnDays || 14)) stale++;
        });
        return { priced: priced, missing: missing, stale: stale };
    }

    var Store = {
        SCHEMA_VERSION: SCHEMA_VERSION,
        STORAGE_KEY: STORAGE_KEY,
        uid: uid,
        todayISO: todayISO,
        seedState: seedState,
        defaultSettings: defaultSettings,
        migrate: migrate,
        load: load,
        save: save,
        requestPersist: requestPersist,
        exportPayload: exportPayload,
        importPayload: importPayload,
        stats: stats,
        mode: function () { return storageMode; }
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = Store;
    global.Store = Store;
})(typeof window !== 'undefined' ? window : this);
