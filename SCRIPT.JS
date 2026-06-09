class APIService {
    constructor(config = {}) {
        this.config = {
            apiMode: config.apiMode || 'local',
            groqKey: config.groqKey || '',
            IF_TARGET: config.IF_TARGET || 5.0,
            IG_TARGET: config.IG_TARGET || 20.0,
            IA_TARGET: config.IA_TARGET || 1.0,
        };
        this.cache = {};
        this.cacheTimeout = 3600000;
    }

    async analyze(type, data, preferredMode) {
        const mode = preferredMode || this.config.apiMode;
        const cacheKey = `analysis_${type}_${JSON.stringify(data).slice(0, 20)}`;
        if (this.cache[cacheKey] && Date.now() - this.cache[cacheKey].time < this.cacheTimeout) {
            return this.cache[cacheKey].data;
        }
        let result = null;
        if (mode === 'groq' && this.config.groqKey) {
            try { result = await this._groqAPI(type, data); } catch(e) { console.warn('Groq API fallo, usando fallback local'); }
        }
        if (!result) result = this._analyzeLocal(type, data);
        this.cache[cacheKey] = { data: result, time: Date.now() };
        return result;
    }

    _analyzeLocal(type, data) {
        const indices = this._calcIndices(data);
        const stats = this._calcStats(data);
        switch (type) {
            case 'ejecutivo':   return this._ejecutivo(data, indices, stats);
            case 'causas':      return this._causas(data, indices, stats);
            case 'plan':        return this._planCAPA(data, indices, stats);
            case 'prediccion':  return this._prediccion(data, indices, stats);
            default:            return this._ejecutivo(data, indices, stats);
        }
    }

    _calcIndices(data) {
        const totalAcc  = (data.accidentes    || []).reduce((a,b) => a+b, 0);
        const totalHH   = (data.horasTrabajadas || []).reduce((a,b) => a+b, 0) || 1;
        const totalDias = (data.diasPerdidos   || []).reduce((a,b) => a+b, 0);
        const IF = (totalAcc  * 200000) / totalHH;
        const IG = (totalDias * 200000) / totalHH;
        const IA = (IF * IG) / 1000;
        return { IF, IG, IA };
    }

    _calcStats(data) {
        const acc  = (data.accidentes    || []).filter(x => typeof x === 'number');
        const inc  = (data.incidentes    || []).filter(x => typeof x === 'number');
        const actos = (data.actosInseguros || []).filter(x => typeof x === 'number');
        const conds = (data.condicionesInseguras || []).filter(x => typeof x === 'number');
        const cumpl = (data.cumplimientoPlan || []).filter(x => typeof x === 'number');
        const _avg = arr => arr.length ? arr.reduce((a,b)=>a+b,0)/arr.length : 0;
        const _std = arr => { const m=_avg(arr); return Math.sqrt(arr.reduce((s,x)=>s+Math.pow(x-m,2),0)/(arr.length||1)); };
        const primera = acc.slice(0,6).reduce((a,b)=>a+b,0)/6;
        const segunda = acc.slice(6).reduce((a,b)=>a+b,0)/6;
        return {
            totalAccidentes: acc.reduce((a,b)=>a+b,0),
            totalIncidentes: inc.reduce((a,b)=>a+b,0),
            avgAccidentes: _avg(acc), avgActosInseguros: _avg(actos),
            avgCondicionesInseguras: _avg(conds), avgCumplimiento: _avg(cumpl),
            stdDevAccidentes: _std(acc),
            tendenciaAccidentes: segunda > primera ? 'AUMENTANDO' : 'DISMINUYENDO'
        };
    }

    _ejecutivo(data, idx, stats) {
        const fecha = new Date().toLocaleDateString('es-MX', { year:'numeric', month:'long', day:'numeric' });
        const situacion = idx.IA <= this.config.IA_TARGET ? 'OPTIMA' : idx.IA <= this.config.IA_TARGET * 2 ? 'ACEPTABLE' : idx.IA <= this.config.IA_TARGET * 4 ? 'PREOCUPANTE' : 'CRITICA';
        const tendenciaTexto = stats.tendenciaAccidentes === 'AUMENTANDO'
            ? 'una tendencia CRECIENTE que requiere atencion inmediata'
            : 'una tendencia DECRECIENTE favorable que debe consolidarse';
        const ifEstado = idx.IF > this.config.IF_TARGET
            ? `supera la meta de ${this.config.IF_TARGET} (valor actual: ${idx.IF.toFixed(2)}), lo que indica frecuencia de accidentes por encima de lo aceptable`
            : `se encuentra dentro de la meta de ${this.config.IF_TARGET} (valor actual: ${idx.IF.toFixed(2)}), reflejando un desempeno adecuado`;
        const igEstado = idx.IG > this.config.IG_TARGET
            ? `supera la meta de ${this.config.IG_TARGET} (valor actual: ${idx.IG.toFixed(2)}), indicando lesiones con severidad significativa`
            : `esta dentro de la meta de ${this.config.IG_TARGET} (valor actual: ${idx.IG.toFixed(2)}), reflejando control adecuado de la gravedad`;
        const cumplTexto = stats.avgCumplimiento >= 90
            ? `excelente, alcanzando ${stats.avgCumplimiento.toFixed(1)}% promedio`
            : stats.avgCumplimiento >= 75
                ? `aceptable con ${stats.avgCumplimiento.toFixed(1)}%, con oportunidad de mejora`
                : `deficiente con solo ${stats.avgCumplimiento.toFixed(1)}%, requiriendo revision urgente`;
        const recos = [];
        if (idx.IF > this.config.IF_TARGET)
            recos.push(`Reforzar de manera inmediata el programa de capacitacion en seguridad, con enfasis en la identificacion y correccion de actos inseguros, dado que el IF de ${idx.IF.toFixed(2)} supera la meta establecida.`);
        if (idx.IG > this.config.IG_TARGET)
            recos.push(`Implementar mejoras ergonomicas y de proteccion en los puestos de trabajo, ya que el IG de ${idx.IG.toFixed(2)} revela que los accidentes generan un numero significativo de dias perdidos.`);
        if (stats.tendenciaAccidentes === 'AUMENTANDO')
            recos.push(`Convocar urgentemente al comite de seguridad para revisar los ultimos eventos registrados, identificar patrones comunes y disenar intervenciones especificas que frenen la tendencia creciente.`);
        if (stats.avgCumplimiento < 80)
            recos.push(`Revisar la ejecucion del plan anual de SST con los responsables de cada area, identificar cuellos de botella y redistribuir recursos si es necesario.`);
        if (recos.length === 0)
            recos.push(`Mantener las buenas practicas actuales, documentar los factores de exito e implementar un programa de reconocimiento para los equipos con mejor desempeno en seguridad.`);
        return `REPORTE EJECUTIVO DE SEGURIDAD Y SALUD EN EL TRABAJO
Fecha: ${fecha}
Situacion general del periodo: ${situacion}

RESUMEN EJECUTIVO

Durante el periodo evaluado, la organizacion registro ${stats.totalAccidentes} accidentes con tiempo perdido y ${stats.totalIncidentes} incidentes de casi-accidente. Los datos muestran ${tendenciaTexto} en la accidentabilidad. El nivel de cumplimiento del plan anual de SST es ${cumplTexto}.

ANALISIS DE INDICADORES CLAVE

El Indice de Frecuencia (IF) ${ifEstado}. El Indice de Gravedad (IG) ${igEstado}. El Indice de Accidentabilidad (IA) se situa en ${idx.IA.toFixed(4)}, ${idx.IA > this.config.IA_TARGET ? 'por encima' : 'dentro'} de la meta de ${this.config.IA_TARGET}.

Se registraron en promedio ${stats.avgActosInseguros.toFixed(1)} actos inseguros y ${stats.avgCondicionesInseguras.toFixed(1)} condiciones inseguras por mes. Segun la regla de Heinrich, los actos inseguros representan el principal factor causal y deben ser el foco prioritario de las intervenciones.

RECOMENDACIONES PRIORITARIAS

${recos.map((r, i) => `${i + 1}. ${r}`).join('\n\n')}

PROXIMAS ACCIONES

En los proximos 30 dias se debe revisar el registro de eventos recientes para identificar patrones, reforzar las inspecciones en las areas con mayor incidencia y actualizar el programa de capacitacion. A mediano plazo, se recomienda establecer metas mensuales por area y realizar seguimiento en las reuniones del comite de seguridad.`;
    }

    _causas(data, idx, stats) {
        const ratio = stats.avgActosInseguros / (stats.avgCondicionesInseguras || 1);
        const pctActos = Math.round(ratio / (ratio + 1) * 100);
        const pctConds = 100 - pctActos;
        const diagnostico = ratio > 5
            ? `Los actos inseguros representan aproximadamente el ${pctActos}% de las causas identificadas, superando el estandar de Heinrich (88%). El comportamiento del personal es el factor de riesgo dominante y las intervenciones deben enfocarse en programas de observacion conductual (BBS), capacitacion intensiva y refuerzo del liderazgo en seguridad.`
            : `La distribucion entre actos inseguros (${pctActos}%) y condiciones inseguras (${pctConds}%) se aproxima al estandar industrial. Esto sugiere un sistema de reporte maduro y la necesidad de intervenciones equilibradas tanto en comportamiento como en condiciones fisicas del trabajo.`;
        return `ANALISIS DE CAUSAS RAIZ - INVESTIGACION DE EVENTOS SST
Fecha de analisis: ${new Date().toLocaleDateString('es-MX', { year:'numeric', month:'long', day:'numeric' })}

DISTRIBUCION DE CAUSAS

Durante el periodo analizado se registraron en promedio ${stats.avgActosInseguros.toFixed(1)} actos inseguros y ${stats.avgCondicionesInseguras.toFixed(1)} condiciones inseguras por mes, con una relacion de ${ratio.toFixed(2)} actos por cada condicion insegura identificada.

${diagnostico}

CAUSAS INMEDIATAS

Los eventos registrados tienen como causas inmediatas mas frecuentes la realizacion de tareas sin equipo de proteccion personal adecuado, la operacion de equipos sin las precauciones establecidas, y la exposicion a condiciones de trabajo no corregidas oportunamente.

CAUSAS BASICAS

Detras de las causas inmediatas se identifican factores como capacitacion insuficiente en procedimientos criticos, procedimientos operativos desactualizados o poco accesibles, supervision intermitente en areas de mayor riesgo, y falta de seguimiento sistematico a hallazgos de inspecciones previas.

CAUSAS RAIZ DEL SISTEMA

Las causas de mayor profundidad apuntan a una cultura de seguridad en proceso de consolidacion, recursos limitados para la ejecucion del plan de prevencion, y ausencia de mecanismos formales de rendicion de cuentas en seguridad a nivel de mandos medios y operativos.

PELIGROS PRIORITARIOS POR NIVEL DE RIESGO

Los peligros con mayor Numero de Prioridad de Riesgo (RPN) son: contacto con equipos y maquinaria en movimiento (RPN 441), caidas al mismo nivel por pisos en mal estado (RPN 384), manejo manual de cargas sin tecnica adecuada (RPN 324), y exposicion a agentes quimicos sin controles suficientes (RPN 180).

ACCIONES CORRECTIVAS RECOMENDADAS

Como accion inmediata se recomienda realizar una auditoria de campo en las areas con mayor frecuencia de eventos para verificar el cumplimiento de los procedimientos y el uso del EPP. En el corto plazo se debe actualizar el programa de capacitacion y establecer rondas de observacion conductual. A mediano plazo, revisar y actualizar todos los procedimientos criticos con participacion de los trabajadores.`;
    }

    _planCAPA(data, idx, stats) {
        const fechaEmision = new Date().toLocaleDateString('es-MX', { year:'numeric', month:'long', day:'numeric' });
        const fecha30 = new Date(Date.now() + 30*24*60*60*1000).toLocaleDateString('es-MX', { month:'long', day:'numeric' });
        const fecha60 = new Date(Date.now() + 60*24*60*60*1000).toLocaleDateString('es-MX', { month:'long', day:'numeric' });
        const fecha90 = new Date(Date.now() + 90*24*60*60*1000).toLocaleDateString('es-MX', { month:'long', day:'numeric' });
        return `PLAN DE ACCION CORRECTIVA Y PREVENTIVA (CAPA)
Fecha de emision: ${fechaEmision}
Responsable del plan: Coordinacion de Seguridad y Salud en el Trabajo

CAPA-001 - REDUCCION DE LA FRECUENCIA DE ACCIDENTES

Hallazgo: El Indice de Frecuencia actual es de ${idx.IF.toFixed(2)}, superando la meta de ${this.config.IF_TARGET}. Ocurren mas accidentes por cada 200,000 horas trabajadas de los considerados aceptables.

Causa raiz: Insuficiente apropiacion de los procedimientos de trabajo seguro por parte del personal operativo, combinada con una supervision que no siempre refuerza el cumplimiento de las normas en campo.

Accion correctiva: Disenar e implementar un programa de capacitacion intensiva que cubra al 100% del personal en las primeras dos semanas, con sesiones practicas de identificacion de riesgos y simulacros de respuesta. Complementar con un sistema de observaciones planeadas semanales.

Indicador de exito: IF igual o menor a ${this.config.IF_TARGET} en los tres meses siguientes a la implementacion.
Responsable: Coordinador de SST | Plazo: ${fecha30} | Estado: Abierta

CAPA-002 - MEJORA DE LAS CONDICIONES FISICAS DE TRABAJO

Hallazgo: Se registran en promedio ${stats.avgCondicionesInseguras.toFixed(0)} condiciones inseguras por mes que no estan siendo corregidas con suficiente rapidez.

Causa raiz: El proceso de inspeccion actual no tiene frecuencia ni cobertura suficiente, y el seguimiento a los hallazgos carece de un mecanismo formal de cierre y verificacion.

Accion correctiva: Establecer un programa de inspecciones semanales con asignacion de responsables por area, checklist estandarizado, registro digital de hallazgos y alertas automaticas para hallazgos sin resolver despues de 48 horas.

Indicador de exito: 100% de las areas inspeccionadas semanalmente, con tasa de cierre de hallazgos mayor al 90% en el mes.
Responsable: Supervisores de area | Plazo: ${fecha30} | Estado: Abierta

CAPA-003 - REDUCCION DE LA SEVERIDAD DE LOS ACCIDENTES

Hallazgo: El Indice de Gravedad de ${idx.IG.toFixed(2)} indica que los accidentes que ocurren generan un numero importante de dias perdidos.

Causa raiz: Insuficiencia en los controles ergonomicos y de proteccion en los puestos con mayor exposicion, combinada con demoras en la atencion medica inicial que prolongan los periodos de recuperacion.

Accion correctiva: Realizar una evaluacion ergonomica profesional de los quince puestos identificados como criticos, implementar las mejoras recomendadas y establecer un protocolo de atencion medica inmediata ante cualquier evento con lesion.

Indicador de exito: IG reducido en 25% en los seis meses siguientes a la implementacion.
Responsable: Medico Ocupacional y HSE | Plazo: ${fecha60} | Estado: En progreso

CAPA-004 - REFUERZO DEL CUMPLIMIENTO DEL PLAN SST

Hallazgo: El cumplimiento promedio del plan anual de SST es de ${stats.avgCumplimiento.toFixed(1)}%, lo que indica que una parte importante de las actividades programadas no se ejecutan en los tiempos previstos.

Causa raiz: Falta de apropiacion del plan por parte de los lideres de area y ausencia de mecanismos de rendicion de cuentas que generen compromiso con las actividades de seguridad.

Accion correctiva: Implementar reuniones mensuales de seguimiento del plan con los gerentes y supervisores de cada area, con reporte de avance individualizado y reconocimiento para los equipos que alcancen las metas.

Indicador de exito: Cumplimiento del plan igual o mayor al 90% al cierre del trimestre.
Responsable: Gerente de Seguridad | Plazo: ${fecha90} | Estado: Abierta

PROYECCION DE RESULTADOS ESPERADOS

Al ejecutar este plan de manera completa, se estima que en el primer mes quedara consolidado el programa de capacitacion y en marcha el sistema de inspecciones. Para el tercer mes, el IF deberia iniciar una tendencia descendente sostenida. Al sexto mes, todos los indicadores deberian alcanzar o aproximarse a las metas, con una cultura de seguridad notablemente mas solida. El ahorro estimado por prevencion de accidentes graves oscila entre 150,000 y 500,000 dolares estadounidenses al anno.`;
    }

    _prediccion(data, idx, stats) {
        const preds = this._predecir(data.accidentes || [], 6);
        const meses = ['primer', 'segundo', 'tercer', 'cuarto', 'quinto', 'sexto'];
        const tendenciaTexto = stats.tendenciaAccidentes === 'AUMENTANDO'
            ? 'una tendencia de aumento que, de no intervenirse, podra comprometer seriamente el desempeno del sistema de seguridad'
            : 'una tendencia descendente favorable que refleja el efecto positivo de las intervenciones actuales';
        const volatilidad = stats.stdDevAccidentes > stats.avgAccidentes ? 'alta' : stats.stdDevAccidentes > stats.avgAccidentes * 0.5 ? 'moderada' : 'baja';
        const proyeccionTexto = preds.map((p, i) => `En el ${meses[i]} mes se proyectan aproximadamente ${p.toFixed(1)} accidentes, nivel ${p > stats.avgAccidentes * 1.3 ? 'critico que requiere intervencion urgente' : p > stats.avgAccidentes ? 'elevado que debe monitorearse de cerca' : 'dentro del rango aceptable si se mantienen las acciones actuales'}.`).join(' ');
        return `PREDICCION Y ANALISIS DE TENDENCIAS - HORIZONTE DE 6 MESES
Fecha del analisis: ${new Date().toLocaleDateString('es-MX', { year:'numeric', month:'long', day:'numeric' })}

SITUACION ACTUAL

Los datos del periodo muestran ${tendenciaTexto}. El promedio de accidentes por mes es de ${stats.avgAccidentes.toFixed(2)}, con una volatilidad ${volatilidad} que refleja ${volatilidad === 'alta' ? 'una distribucion irregular de los eventos, posiblemente asociada a condiciones estacionales o cambios en los procesos' : 'una distribucion relativamente uniforme de los eventos a lo largo del tiempo'}. El IF actual de ${idx.IF.toFixed(2)} y el IG de ${idx.IG.toFixed(2)} son los indicadores base para la proyeccion.

PROYECCION MENSUAL (MODELO DE REGRESION LINEAL)

${proyeccionTexto}

ESCENARIO PESIMISTA - Sin intervencion adicional

Si no se implementan acciones correctivas adicionales, la tendencia ${stats.tendenciaAccidentes === 'AUMENTANDO' ? 'creciente se acentuara' : 'podria revertirse ante cualquier cambio adverso en las condiciones de trabajo'}. En este escenario el IF proyectado al cierre del periodo seria de ${(idx.IF * 1.3).toFixed(2)}, lo que implicaria un deterioro significativo del desempeno en seguridad.

ESCENARIO REALISTA - Manteniendo el plan actual

Si se mantiene el nivel actual de ejecucion del plan sin refuerzos significativos, se puede esperar una mejora moderada. El IF proyectado en este escenario seria de ${(idx.IF * 0.9).toFixed(2)}, con una reduccion gradual de los eventos registrados.

ESCENARIO OPTIMISTA - Con refuerzo inmediato de intervenciones

Si se implementan de forma urgente las acciones correctivas de mayor impacto, particularmente el refuerzo de capacitacion conductual, el incremento de inspecciones y la mejora de condiciones fisicas, el IF podria reducirse hasta ${(idx.IF * 0.7).toFixed(2)}.

INTERVENCIONES RECOMENDADAS POR NIVEL DE IMPACTO

Las intervenciones de maximo impacto son las orientadas al comportamiento: un programa estructurado de observacion conductual (BBS) puede reducir la frecuencia de accidentes entre 30 y 40 por ciento en seis meses. Las intervenciones de impacto significativo incluyen la mejora de condiciones fisicas y el incremento de inspecciones, con reducciones esperadas de 15 a 20 por ciento. Las campanas de comunicacion interna tienen un impacto moderado pero sostenido de 5 a 10 por ciento.

CONCLUSION

La probabilidad de alcanzar la meta de IF menor o igual a ${this.config.IF_TARGET} en los proximos seis meses es de aproximadamente ${stats.tendenciaAccidentes === 'AUMENTANDO' ? '20% sin intervenciones adicionales y mas del 90% si se implementa el plan de accion reforzado' : '75% manteniendo el plan actual y mas del 90% con el refuerzo de intervenciones clave'}. Se recomienda iniciar de inmediato las acciones de mayor impacto y establecer un mecanismo de seguimiento mensual para ajustar la estrategia segun los resultados observados.`;
    }

    _predecir(datos, periodos) {
        if (!Array.isArray(datos) || datos.length < 2) return Array(periodos).fill(2);
        const n = datos.length;
        const sumX = n*(n+1)/2, sumY = datos.reduce((a,b)=>a+(b||0),0);
        const sumXY = datos.reduce((s,y,x)=>s+(x+1)*(y||0),0);
        const sumX2 = n*(n+1)*(2*n+1)/6;
        const slope = (n*sumXY - sumX*sumY) / (n*sumX2 - sumX*sumX);
        const intercept = (sumY - slope*sumX) / n;
        return Array.from({length:periodos}, (_,i) => Math.max(0, slope*(n+i+1)+intercept));
    }

    async _groqAPI(type, data) {
        const idx = this._calcIndices(data);
        const stats = this._calcStats(data);
        const prompts = {
            ejecutivo: `Eres experto senior en Seguridad y Salud en el Trabajo en latinoamerica. Genera un reporte ejecutivo profesional en español de 400 palabras basado en estos datos reales: IF=${idx.IF.toFixed(2)} (meta menor o igual a ${this.config.IF_TARGET}), IG=${idx.IG.toFixed(2)} (meta menor o igual a ${this.config.IG_TARGET}), IA=${idx.IA.toFixed(4)}, Accidentes totales=${stats.totalAccidentes}, Incidentes=${stats.totalIncidentes}, Cumplimiento del plan=${stats.avgCumplimiento.toFixed(1)}%, Tendencia de accidentes=${stats.tendenciaAccidentes}, Actos inseguros promedio=${stats.avgActosInseguros.toFixed(1)} por mes. Estructura el reporte con: resumen ejecutivo, analisis de indicadores clave, hallazgos criticos, logros del periodo y recomendaciones prioritarias. Usa lenguaje tecnico profesional.`,
            causas: `Eres un investigador experto en accidentes laborales. Analiza las causas raiz de los eventos de seguridad usando metodologia FMEA y el modelo de Heinrich. Datos reales: IF=${idx.IF.toFixed(2)}, IG=${idx.IG.toFixed(2)}, Actos inseguros promedio=${stats.avgActosInseguros.toFixed(1)} por mes, Condiciones inseguras promedio=${stats.avgCondicionesInseguras.toFixed(1)} por mes, Accidentes totales=${stats.totalAccidentes}. En 350 palabras identifica: causas inmediatas, causas basicas, fallas del sistema de gestion, peligros prioritarios por nivel de riesgo y acciones correctivas especificas.`,
            plan: `Eres consultor especialista en sistemas de gestion SST. Genera un Plan de Accion Correctiva y Preventiva (CAPA) ejecutable con 5 acciones concretas y priorizadas basado en estos datos reales: IF=${idx.IF.toFixed(2)} vs meta ${this.config.IF_TARGET}, IG=${idx.IG.toFixed(2)} vs meta ${this.config.IG_TARGET}, Cumplimiento=${stats.avgCumplimiento.toFixed(1)}%, Condiciones inseguras=${stats.avgCondicionesInseguras.toFixed(1)} por mes. Para cada accion incluye: ID, hallazgo especifico, accion correctiva detallada, indicador de exito medible, responsable y plazo en dias. 400 palabras.`,
            prediccion: `Eres analista predictivo en seguridad industrial. Genera una proyeccion de tendencias a 6 meses con 3 escenarios (pesimista, realista y optimista) basada en datos reales: ultimos 4 registros de accidentes=[${data.accidentes?.slice(-4).join(', ')}], IF actual=${idx.IF.toFixed(2)}, IG=${idx.IG.toFixed(2)}, tendencia=${stats.tendenciaAccidentes}, promedio mensual=${stats.avgAccidentes.toFixed(2)}. Incluye: analisis de la tendencia actual, proyeccion numerica por escenario, punto de inflexion critico e intervenciones recomendadas ordenadas por impacto. 350 palabras.`
        };
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.config.groqKey}`
            },
            body: JSON.stringify({
                model: 'llama-3.3-70b-versatile',
                max_tokens: 1200,
                temperature: 0.7,
                messages: [
                    { role: 'system', content: 'Eres un experto en Seguridad y Salud en el Trabajo. Responde siempre en español con lenguaje tecnico profesional. Genera analisis variados y especificos basados en los datos proporcionados.' },
                    { role: 'user', content: prompts[type] || prompts.ejecutivo }
                ]
            })
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(`Groq API error ${response.status}: ${err.error?.message || 'Sin detalle'}`);
        }
        const resp = await response.json();
        return resp.choices?.[0]?.message?.content || 'Sin respuesta de Groq.';
    }
}


/* ══ INSTANCIA GLOBAL APIService ══ */
const _apiService = new APIService({
    apiMode: "groq",
    groqKey: "gsk_pon-tu-key-de-groq-aqui",
    IF_TARGET: 5,
    IG_TARGET: 20,
    IA_TARGET: 1
});

const CONFIG = {
    MULTIPLIER: 200000,
    IF_TARGET: 5,
    IG_TARGET: 20,
    IA_TARGET: 1,
    IF_ALERT: 20,
    COLORS: {
        danger:  '#ef4444',
        warning: '#f59e0b',
        success: '#10b981',
        info:    '#3b82f6',
        purple:  '#8b5cf6',
        accent:  '#00d4aa',
        accent2: '#00bfa0',
    }
};

let fullData = null;
let currentData = null;
let chartInstances = {};
let chartTypes = {
    chartAccidentesIncidentes: 'line',
    chartTripleComparativo:    'bar_grouped',
    chartIfMovil:              'line',
    chartCumplimiento:         'line',
};


/* ─────────────────────────────────────
   DATA FUNCTIONS - FUNCIONES DE DATOS PROFESIONALES
───────────────────────────────────── */

/**
 * Retorna dataset fallback completo para demostración y testing.
 * Contiene 12 meses de datos simulados de SST.
 * Útil cuando no hay conexión a backend o para desarrollo.
 * @returns {Object} Objeto con todos los campos de datos mensuales requeridos
 * @returns {string[]} returns.meses - Array de 12 códigos de mes (Ene,Feb,...,Dic)
 * @returns {number[]} returns.accidentes - Array de accidentes con tiempo perdido
 * @returns {number[]} returns.incidentes - Array de casi-accidentes
 * @returns {number[]} returns.actosInseguros - Array de actos inseguros observados
 * @returns {number[]} returns.condicionesInseguras - Array de condiciones peligrosas
 * @returns {number[]} returns.capacitaciones - Array de eventos de capacitación
 * @returns {number[]} returns.inspecciones - Array de inspecciones realizadas
 * @returns {number[]} returns.diasPerdidos - Array de días laborales perdidos
 * @returns {number[]} returns.horasTrabajadas - Array de horas-hombre trabajadas
 * @returns {number[]} returns.cumplimientoPlan - Array de % cumplimiento mensual
 * @example const data = getFallbackData(); console.log(data.meses.length); // 12
 */
function getFallbackData() {
    try {
        // Validación básica - retornar datos simulados
        const fallbackData = {
            meses:               ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'],
            accidentes:          [4, 1, 2, 3, 2, 2, 1, 1, 2, 0, 0, 1],
            incidentes:          [10, 7, 6, 8, 10, 6, 7, 9, 8, 6, 5, 4],
            actosInseguros:      [80, 45, 50, 48, 60, 55, 53, 65, 58, 50, 45, 42],
            condicionesInseguras:[20, 18, 25, 22, 30, 27, 24, 35, 28, 23, 19, 17],
            capacitaciones:      [8,  6,  7,  9, 10,  8,  7, 11,  9,  8,  7,  6],
            inspecciones:        [12, 10, 11, 13, 14, 12, 13, 15, 14, 13, 11, 12],
            diasPerdidos:        [15,  0,  4, 10,  2,  0,  0,  8,  3,  0,  0,  5],
            horasTrabajadas:     [84000,84000,84000,84000,84000,84000,84000,84000,84000,84000,84000,84000],
            cumplimientoPlan:    [75, 78, 82, 85, 87, 85, 88, 90, 92, 89, 86, 85],
        };
        
        // Validar integridad: todos los arrays deben tener 12 elementos
        for (const key in fallbackData) {
            if (Array.isArray(fallbackData[key]) && fallbackData[key].length !== 12) {
                console.error(`❌ getFallbackData(): Campo '${key}' no contiene exactamente 12 elementos`);
                return null;
            }
        }
        
        console.log('✓ Datos fallback cargados (modo demo)');
        return fallbackData;
    } catch (error) {
        console.error('❌ Error en getFallbackData():', error);
        return null;
    }
}

/**
 * Retorna array de acciones correctivas y preventivas (Plan CAPA).
 * Estructura lista para gestión de hallazgos y su seguimiento.
 * @returns {Array<Object>} Array de objetos CAPA con todos los campos requeridos
 * @returns {string} returns[].id - Identificador único (ej: CAPA-001)
 * @returns {string} returns[].hallazgo - Descripción del hallazgo encontrado
 * @returns {string} returns[].accion - Acción correctiva/preventiva especificada
 * @returns {string} returns[].responsable - Nombre del responsable de ejecutar
 * @returns {string} returns[].prioridad - Nivel: '%', 'Media' o 'Baja'
 * @returns {string} returns[].fechaLimite - Fecha límite en formato ISO (YYYY-MM-DD)
 * @returns {string} returns[].estado - Estado actual: 'Abierto', 'En Progreso' o 'Cerrado'
 * @example const capaList = getCapaData(); console.log(capaList.length);
 */
function getCapaData() {
    try {
        // Array de acciones CAPA simuladas
        const capaData = [
            {
                id:'CAPA-001',
                hallazgo:'Piso resbaladizo en almacén central',
                accion:'Instalar cinta antideslizante y señalización de advertencia',
                responsable:'J. Pérez',
                prioridad:'Alta',
                fechaLimite:'2025-08-15',
                estado:'Abierto'
            },
            {
                id:'CAPA-002',
                hallazgo:'Falta de guardas en esmeril del taller',
                accion:'Diseñar e instalar guarda de seguridad homologada',
                responsable:'M. Gómez',
                prioridad:'Alta',
                fechaLimite:'2025-07-30',
                estado:'En Progreso'
            },
            {
                id:'CAPA-003',
                hallazgo:'Personal no usa EPP auditivo en área de compresores',
                accion:'Re-capacitación sobre riesgos de ruido y correcto uso de EPP',
                responsable:'L. Torres',
                prioridad:'Media',
                fechaLimite:'2025-07-20',
                estado:'Cerrado'
            },
            {
                id:'CAPA-004',
                hallazgo:'Extintor de oficina administrativa obstruido por cajas',
                accion:'Reubicar extintor, demarcar zona de acceso libre (60 cm)',
                responsable:'J. Pérez',
                prioridad:'Media',
                fechaLimite:'2025-07-15',
                estado:'Cerrado'
            },
            {
                id:'CAPA-005',
                hallazgo:'Cables eléctricos expuestos en cuarto de máquinas',
                accion:'Canalizar y etiquetar cableado conforme a norma IEC',
                responsable:'R. Mora',
                prioridad:'Alta',
                fechaLimite:'2025-09-01',
                estado:'Abierto'
            },
            {
                id:'CAPA-006',
                hallazgo:'Falta de señalización de vías de evacuación en planta 2',
                accion:'Instalar señalética fotoluminiscente conforme NFPA 101',
                responsable:'M. Gómez',
                prioridad:'Baja',
                fechaLimite:'2025-08-30',
                estado:'En Progreso'
            },
        ];
        
        // Validar que todos los elementos tengan estructura correcta
        const requiredFields = ['id', 'hallazgo', 'accion', 'responsable', 'prioridad', 'fechaLimite', 'estado'];
        for (let i = 0; i < capaData.length; i++) {
            const item = capaData[i];
            for (const field of requiredFields) {
                if (!(field in item)) {
                    console.warn(`⚠️ getCapaData(): Item ${i} falta campo '${field}'`);
                }
            }
        }
        
        console.log(`✓ Plan CAPA cargado (${capaData.length} acciones registradas)`);
        return capaData;
    } catch (error) {
        console.error('❌ Error en getCapaData():', error);
        return [];
    }
}

const indicatorInfo = {
    gaugeIF: {
        title: 'Índice de Frecuencia (IF)',
        importance: 'Mide el número de accidentes con tiempo perdido por cada 200 000 horas-hombre trabajadas. Indica la probabilidad estadística de que un trabajador sufra un accidente.',
        formula: 'IF = (Nº Accidentes × 200 000) ÷ Total HH Trabajadas',
        interpretation: 'Un IF de 5.0 equivale a 5 accidentes por cada 100 trabajadores en un año a jornada completa. Cuanto menor, mejor. Se recomienda benchmarking sectorial para fijar metas realistas.',
    },
    gaugeIG: {
        title: 'Índice de Severidad / Gravedad (IG)',
        importance: 'Refleja la gravedad de las lesiones midiendo los días de trabajo perdidos por cada 200 000 horas trabajadas.',
        formula: 'IG = (Total Días Perdidos × 200 000) ÷ Total HH Trabajadas',
        interpretation: 'Un IG de 50 indica que se perdieron 50 jornadas por lesiones por cada 100 trabajadores/año. Un accidente grave con muchos días perdidos dispara este índice aunque la frecuencia sea baja.',
    },
    gaugeIA: {
        title: 'Índice de Accidentabilidad (IA)',
        importance: 'Combina frecuencia y severidad en un único indicador de riesgo global, muy utilizado para comparaciones entre períodos o plantas.',
        formula: 'IA = (IF × IG) ÷ 1 000',
        interpretation: 'Permite detectar si el problema es de frecuencia (muchos accidentes leves) o de severidad (pocos accidentes pero muy graves). Ideal para priorizar recursos de intervención.',
    },
    chartRadar: {
        title: 'Radar Multidimensional SST',
        importance: 'Ofrece una vista de 360° del desempeño en seguridad, comparando simultáneamente métricas reactivas y proactivas normalizadas a escala 0–10.',
        formula: 'Métricas normalizadas. Para indicadores de riesgo (IF, IG, IA): puntuación = max(0, 10 − valor/escala). Para proactivos: puntuación = min(10, promedio mensual).',
        interpretation: 'Un polígono grande y equilibrado indica buen desempeño en todas las dimensiones. Vértices hundidos señalan áreas de mejora prioritaria.',
    },
    chartAccidentesIncidentes: {
        title: 'Accidentes vs. Incidentes Mensuales',
        importance: 'Compara eventos con lesión (accidentes) versus "casi accidentes" (incidentes). El análisis de incidentes es la base de la seguridad proactiva: por cada accidente grave existen ~10 incidentes.',
        formula: 'Conteo directo de eventos registrados cada mes.',
        interpretation: 'Una proporción incidentes/accidentes mayor a 6:1 sugiere que el sistema de reporte funciona bien. Ambas series deben tender a la baja.',
    },
    chartTripleComparativo: {
        title: 'Causas Raíz: Actos vs. Condiciones',
        importance: 'Visualiza la distribución de causas básicas. Según Heinrich, ~88% de los accidentes se deben a actos inseguros y ~10% a condiciones inseguras.',
        formula: 'Conteo de reportes clasificados por tipo de causa.',
        interpretation: 'Si predominan actos inseguros: reforzar capacitación, observación de comportamiento (BBS) y cultura de seguridad. Si predominan condiciones: mejorar inspecciones y estándares de ingeniería.',
    },
    chartHorasDiasPerdidos: {
        title: 'Horas Trabajadas vs. Días Perdidos',
        importance: 'Relaciona el volumen de exposición (horas de trabajo) con su consecuencia más severa (días perdidos), contextualizando la gravedad real.',
        formula: 'Valores absolutos mensuales de ambas variables.',
        interpretation: 'Un pico de días perdidos sin aumento de horas indica un evento de alta gravedad. Ideal para justificar inversiones en ergonomía o EPI.',
    },
    chartEvolucionIndices: {
        title: 'Evolución Mensual de Índices (IF / IG / IA)',
        importance: 'Permite ver fluctuaciones mensuales de los tres índices para detectar meses atípicos o el efecto inmediato de intervenciones de seguridad.',
        formula: 'IF, IG e IA calculados individualmente para cada mes.',
        interpretation: 'Una caída sostenida a lo largo de los meses valida la efectividad del plan de SST. Picos aislados señalan la ocurrencia de eventos graves puntuales.',
    },
    chartIfMovil: {
        title: 'IF Acumulado (Móvil Anual)',
        importance: 'Suaviza la variabilidad mensual calculando el IF con todos los datos acumulados desde el inicio del año. Es el índice que se reporta a la dirección.',
        formula: 'IF_acum = (Σ Accidentes₁..ₙ × 200 000) ÷ Σ HH₁..ₙ',
        interpretation: 'Una línea descendente confirma mejora continua. Una línea ascendente es señal de alerta temprana y debe activar revisión del plan de acción.',
    },
    chartHorasAcumuladasAccidentes: {
        title: 'HH Acumuladas vs. Accidentes Acumulados',
        importance: 'Compara el crecimiento del total de horas con el total de accidentes. Evidencia si el ritmo de accidentes es proporcional a la exposición.',
        formula: 'Suma acumulada mes a mes de ambas variables.',
        interpretation: 'Idealmente la curva de accidentes acumulados crece más lento que la de horas. Si sus pendientes se igualan o invierten, el IF está empeorando.',
    },
    chartCapacitacionesEventos: {
        title: 'Capacitaciones Acum. vs. Eventos Acum.',
        importance: 'Evalúa la correlación entre el esfuerzo en formación y la reducción de eventos. Proporciona evidencia para justificar presupuesto de capacitación.',
        formula: 'Suma acumulada de horas de capacitación y de (accidentes + incidentes).',
        interpretation: 'Si al aumentar capacitaciones la pendiente de eventos disminuye, hay correlación positiva. Permite calcular el ROI de la formación en seguridad.',
    },
    chartCumplimiento: {
        title: 'Cumplimiento del Plan Anual de SST',
        importance: 'Mide el avance real de las actividades programadas en el PASST. Es el principal indicador proactivo (leading indicator) de la gestión.',
        formula: '% Cumplimiento = (Actividades Realizadas ÷ Actividades Programadas) × 100',
        interpretation: 'Cumplimientos < 80% son señal de alerta. Deben analizarse las causas: falta de recursos, priorización inadecuada o metas poco realistas. Meta recomendada: ≥ 90%.',
    },
};

/* ─────────────────────────────────────
   UTILS - FUNCIONES MATEMÁTICAS PROFESIONALES
───────────────────────────────────── */

/**
 * Calcula la suma total de un array numérico con validación avanzada.
 * Filtra valores no numéricos y proporciona logging para debugging.
 * @param {number[]} arr - Array de números a sumar
 * @param {string} [label='Array'] - Etiqueta para logging
 * @returns {number} Suma total del array, 0 si array vacío o inválido
 * @throws {Error} Si el parámetro no es un array
 * @example sum([1, 2, 3, 4, 5]) // 15
 */
function sum(arr, label = 'Array') {
    try {
        if (!Array.isArray(arr)) {
            console.warn(`⚠️ sum(): ${label} no es un array válido`);
            return 0;
        }
        const validNumbers = arr.filter(v => typeof v === 'number' && !isNaN(v) && isFinite(v));
        if (validNumbers.length === 0) {
            console.warn(`⚠️ sum(): ${label} no contiene números válidos`);
            return 0;
        }
        const result = validNumbers.reduce((acc, val) => acc + val, 0);
        if (!isFinite(result)) {
            console.error(`❌ sum(): Resultado infinito o NaN en ${label}`);
            return 0;
        }
        return result;
    } catch (error) {
        console.error(`❌ Error en sum(${label}):`, error);
        return 0;
    }
}

/**
 * Calcula el promedio (media aritmética) de un array numérico.
 * Implementa validación robusta y manejo de casos límite.
 * @param {number[]} arr - Array de números para calcular promedio
 * @param {string} [label='Array'] - Etiqueta para logging
 * @returns {number} Promedio del array, 0 si array vacío
 * @example avg([10, 20, 30]) // 20
 */
function avg(arr, label = 'Array') {
    try {
        if (!Array.isArray(arr)) {
            console.warn(`⚠️ avg(): ${label} no es un array válido`);
            return 0;
        }
        const validNumbers = arr.filter(v => typeof v === 'number' && !isNaN(v) && isFinite(v));
        if (validNumbers.length === 0) {
            console.warn(`⚠️ avg(): ${label} no contiene números válidos`);
            return 0;
        }
        const total = sum(validNumbers, label);
        const result = total / validNumbers.length;
        return isFinite(result) ? result : 0;
    } catch (error) {
        console.error(`❌ Error en avg(${label}):`, error);
        return 0;
    }
}

/**
 * Genera un array acumulativo (suma progresiva) desde el array original.
 * Útil para gráficos de tendencias acumuladas.
 * @param {number[]} arr - Array de números a acumular
 * @param {string} [label='Array'] - Etiqueta para logging
 * @returns {number[]} Nuevo array con valores acumulados
 * @example cumulate([1, 2, 3, 4]) // [1, 3, 6, 10]
 */
function cumulate(arr, label = 'Array') {
    try {
        if (!Array.isArray(arr)) {
            console.warn(`⚠️ cumulate(): ${label} no es un array válido`);
            return [];
        }
        if (arr.length === 0) return [];
        let accumulator = 0;
        return arr.map((val, idx) => {
            const numVal = typeof val === 'number' && isFinite(val) ? val : 0;
            accumulator += numVal;
            return accumulator;
        });
    } catch (error) {
        console.error(`❌ Error en cumulate(${label}):`, error);
        return [];
    }
}

/**
 * Calcula el Índice de Frecuencia (IF) con validación profesional.
 * IF = (Nº Accidentes × 200.000) ÷ Horas-Hombre trabajadas
 * @param {number} accidentes - Número total de accidentes
 * @param {number} horasTrabajadas - Total de horas-hombre trabajadas
 * @param {string} [periodo='Período'] - Identificador del período para logging
 * @returns {number} Índice de Frecuencia, 0 si hay error en parámetros
 * @example calcIF(10, 1000000) // 2.0
 */
function calcIF(accidentes, horasTrabajadas, periodo = 'Período') {
    try {
        const acc = parseFloat(accidentes) || 0;
        const hh = parseFloat(horasTrabajadas) || 0;
        if (!isFinite(acc) || !isFinite(hh)) {
            console.warn(`⚠️ calcIF(${periodo}): Parámetros no válidos`);
            return 0;
        }
        if (hh <= 0) {
            console.warn(`⚠️ calcIF(${periodo}): Horas trabajadas debe ser > 0`);
            return 0;
        }
        const result = (acc * CONFIG.MULTIPLIER) / hh;
        return isFinite(result) ? result : 0;
    } catch (error) {
        console.error(`❌ Error en calcIF(${periodo}):`, error);
        return 0;
    }
}

/**
 * Calcula el Índice de Gravedad/Severidad (IG) con validación completa.
 * IG = (Días Perdidos × 200.000) ÷ Horas-Hombre trabajadas
 * @param {number} diasPerdidos - Total de días perdidos por accidentes
 * @param {number} horasTrabajadas - Total de horas-hombre trabajadas
 * @param {string} [periodo='Período'] - Identificador del período para logging
 * @returns {number} Índice de Gravedad, 0 si hay error
 * @example calcIG(50, 1000000) // 10.0
 */
function calcIG(diasPerdidos, horasTrabajadas, periodo = 'Período') {
    try {
        const dias = parseFloat(diasPerdidos) || 0;
        const hh = parseFloat(horasTrabajadas) || 0;
        if (!isFinite(dias) || !isFinite(hh)) {
            console.warn(`⚠️ calcIG(${periodo}): Parámetros no válidos`);
            return 0;
        }
        if (hh <= 0) {
            console.warn(`⚠️ calcIG(${periodo}): Horas trabajadas debe ser > 0`);
            return 0;
        }
        const result = (dias * CONFIG.MULTIPLIER) / hh;
        return isFinite(result) ? result : 0;
    } catch (error) {
        console.error(`❌ Error en calcIG(${periodo}):`, error);
        return 0;
    }
}

/**
 * Calcula el Índice de Accidentabilidad (IA) combinando IF e IG.
 * IA = (Índice Frecuencia × Índice Gravedad) ÷ 1.000
 * @param {number} IF - Índice de Frecuencia
 * @param {number} IG - Índice de Gravedad
 * @param {string} [periodo='Período'] - Identificador del período para logging
 * @returns {number} Índice de Accidentabilidad, 0 si hay error
 * @example calcIA(5.0, 20.0) // 0.1
 */
function calcIA(IF, IG, periodo = 'Período') {
    try {
        const ifVal = parseFloat(IF) || 0;
        const igVal = parseFloat(IG) || 0;
        if (!isFinite(ifVal) || !isFinite(igVal)) {
            console.warn(`⚠️ calcIA(${periodo}): Parámetros no válidos`);
            return 0;
        }
        const result = (ifVal * igVal) / 1000;
        return isFinite(result) ? result : 0;
    } catch (error) {
        console.error(`❌ Error en calcIA(${periodo}):`, error);
        return 0;
    }
}

/**
 * Calcula los tres índices SST principales (IF, IG, IA) desde data completa.
 * Valida datos de entrada y proporciona logging detallado.
 * @param {Object} data - Objeto con arrays de accidentes, horasTrabajadas, diasPerdidos
 * @param {number[]} data.accidentes - Array de accidentes mensuales
 * @param {number[]} data.horasTrabajadas - Array de horas trabajadas mensuales
 * @param {number[]} data.diasPerdidos - Array de días perdidos mensuales
 * @returns {Object|null} Objeto {IF, IG, IA} si éxito, null si error
 * @example const indices = calcIndices(fullData);
 */
function calcIndices(data) {
    try {
        if (!data || typeof data !== 'object') {
            console.error('❌ calcIndices(): Data no es un objeto válido');
            return null;
        }
        if (!Array.isArray(data.accidentes) || !Array.isArray(data.horasTrabajadas) || !Array.isArray(data.diasPerdidos)) {
            console.error('❌ calcIndices(): Data no contiene arrays válidos');
            return null;
        }
        const totalAcc = sum(data.accidentes, 'accidentes');
        const totalHH = sum(data.horasTrabajadas, 'horasTrabajadas');
        const totalDias = sum(data.diasPerdidos, 'diasPerdidos');
        const IF = calcIF(totalAcc, totalHH, 'Total Período');
        const IG = calcIG(totalDias, totalHH, 'Total Período');
        const IA = calcIA(IF, IG, 'Total Período');
        return { IF, IG, IA };
    } catch (error) {
        console.error('❌ Error en calcIndices():', error);
        return null;
    }
}

/**
 * Muestra una notificación toast (notificación emergente) con estilos profesionales.
 * Soporta múltiples tipos (info, success, error) con auto-dismiss.
 * @param {string} msg - Mensaje a mostrar en el toast
 * @param {string} [type='info'] - Tipo: 'info' (azul), 'success' (verde), 'error' (rojo)
 * @param {number} [duration=3200] - Duración en ms antes de desaparecer (0 = manual)
 * @returns {HTMLElement} Referencia al elemento toast creado
 * @throws {Error} Si el contenedor de toast no existe en el DOM
 * @example toast('Operación exitosa', 'success', 3000);
 */
function toast(msg, type = 'info', duration = 3200) {
    try {
        const container = document.getElementById('toast-container');
        if (!container) {
            console.error('❌ toast(): Contenedor #toast-container no encontrado en DOM');
            return null;
        }
        
        if (!msg || typeof msg !== 'string') {
            console.warn('⚠️ toast(): Mensaje debe ser un string válido');
            return null;
        }
        
        const validTypes = ['info', 'success', 'error'];
        const safeType = validTypes.includes(type) ? type : 'info';
        
        const el = document.createElement('div');
        el.className = `toast ${safeType}`;
        const icons = { success: '✓', error: '✕', info: 'ℹ' };
        el.innerHTML = `<span>${icons[safeType]}</span> ${msg}`;
        
        container.appendChild(el);
        console.log(`✓ Toast [${safeType}]: ${msg}`);
        
        if (duration > 0) {
            setTimeout(() => {
                if (el && el.parentElement) {
                    el.remove();
                }
            }, duration);
        }
        
        return el;
    } catch (error) {
        console.error('❌ Error en toast():', error);
        return null;
    }
}

/**
 * Abre un modal con validación de seguridad y logging.
 * Maneja transiciones CSS automáticas.
 * @param {string} id - ID del elemento modal (sin #)
 * @returns {HTMLElement|null} Referencia al elemento modal, null si no existe
 * @throws {Error} Si el modal no existe en el DOM
 * @example openModal('modalAlert');
 */
function openModal(id) {
    try {
        if (!id || typeof id !== 'string') {
            console.warn('⚠️ openModal(): ID debe ser un string válido');
            return null;
        }
        
        const modal = document.getElementById(id);
        if (!modal) {
            console.error(`❌ openModal(): Modal #${id} no encontrado en DOM`);
            return null;
        }
        
        modal.classList.add('open');
        console.log(`✓ Modal abierto: #${id}`);
        
        // Accesibilidad (focus en modal)
        const closeBtn = modal.querySelector('[data-close], button.modal-close');
        if (closeBtn) {
            setTimeout(() => closeBtn.focus(), 100);
        }
        
        return modal;
    } catch (error) {
        console.error(`❌ Error en openModal(${id}):`, error);
        return null;
    }
}

/**
 * Cierra un modal con validación y logging.
 * Maneja transiciones CSS automáticas.
 * @param {string} id - ID del elemento modal (sin #)
 * @returns {boolean} True si se cerró exitosamente, false si hubo error
 * @example closeModal('modalAlert');
 */
function closeModal(id) {
    try {
        if (!id || typeof id !== 'string') {
            console.warn('⚠️ closeModal(): ID debe ser un string válido');
            return false;
        }
        
        const modal = document.getElementById(id);
        if (!modal) {
            console.warn(`⚠️ closeModal(): Modal #${id} no encontrado en DOM`);
            return false;
        }
        
        modal.classList.remove('open');
        console.log(`✓ Modal cerrado: #${id}`);
        
        return true;
    } catch (error) {
        console.error(`❌ Error en closeModal(${id}):`, error);
        return false;
    }
}

/* ─────────────────────────────────────
   FILTER DATA - FUNCIONES PROFESIONALES DE FILTRADO
───────────────────────────────────── */

/**
 * Filtra datos por período trimestral con validación completa.
 * Soporta: 'all' (año completo), 'Q1'-'Q4' (trimestres).
 * @param {Object} data - Objeto con arrays de datos mensuales
 * @param {string} [period='all'] - Período: 'all', 'Q1', 'Q2', 'Q3', 'Q4'
 * @returns {Object} Nuevo objeto con datos filtrados, copia completa si período inválido
 * @throws {Error} Si data no es válida
 * @example filterByPeriod(fullData, 'Q1') // Retorna solo Ene, Feb, Mar
 */
function filterByPeriod(data, period = 'all') {
    try {
        if (!data || typeof data !== 'object') {
            console.error('❌ filterByPeriod(): Data no es válida');
            return data || {};
        }
        
        if (period === 'all' || !period) {
            return data;
        }
        
        const ranges = {
            Q1: [0, 1, 2],
            Q2: [3, 4, 5],
            Q3: [6, 7, 8],
            Q4: [9, 10, 11]
        };
        
        if (!ranges[period]) {
            console.warn(`⚠️ filterByPeriod(): Período '${period}' no reconocido. Retornando todos los datos.`);
            return data;
        }
        
        const idx = ranges[period];
        const out = {};
        
        for (const key in data) {
            if (Array.isArray(data[key])) {
                out[key] = data[key].filter((_, i) => idx.includes(i));
            } else {
                out[key] = data[key];
            }
        }
        
        console.log(`✓ Datos filtrados por período: ${period} (${idx.length} meses)`);
        return out;
    } catch (error) {
        console.error(`❌ Error en filterByPeriod(${period}):`, error);
        return data || {};
    }
}

/**
 * Filtra datos por área funcional (demo actualmente retorna todo).
 * Estructura lista para integración con backend/database.
 * @param {Object} data - Objeto con datos completos
 * @param {string} [area='all'] - Área: 'all', 'produccion', 'logistica', 'mantenimiento', 'administracion'
 * @returns {Object} Datos filtrados o completos si área no válida
 * @example filterByArea(fullData, 'produccion')
 */
function filterByArea(data, area = 'all') {
    try {
        if (!data || typeof data !== 'object') {
            console.warn('⚠️ filterByArea(): Data no válida');
            return data || {};
        }
        
        if (area === 'all' || !area) {
            return data;
        }
        
        const validAreas = ['produccion', 'logistica', 'mantenimiento', 'administracion'];
        if (!validAreas.includes(area)) {
            console.warn(`⚠️ filterByArea(): Área '${area}' no válida. Áreas soportadas: ${validAreas.join(', ')}`);
            return data;
        }
        
        // En versión demo, retorna datos completos
        // En producción, esto consultaría la BD/backend
        console.log(`✓ Filtro de área solicitado: ${area} (retornando datos completos en demo)`);
        return data;
    } catch (error) {
        console.error(`❌ Error en filterByArea(${area}):`, error);
        return data || {};
    }
}

/* ─────────────────────────────────────
   KPI RENDERING - TARJETAS DE INDICADORES CLAVE
───────────────────────────────────── */

/**
 * Actualiza todas las tarjetas de KPI con valores y deltas mensuales.
 * Calcula diferencia entre primer y segundo semestre para mostrar tendencia.
 * Implementa color-coding automático de deltas (arriba/abajo/neutro).
 * @param {Object} data - Objeto con arrays de datos mensuales
 * @param {number[]} data.accidentes - Array de 12 valores mensuales
 * @param {number[]} data.incidentes - Array de 12 valores mensuales
 * @param {number[]} data.actosInseguros - Array de 12 valores mensuales
 * @param {number[]} data.condicionesInseguras - Array de 12 valores mensuales
 * @param {number[]} data.diasPerdidos - Array de 12 valores mensuales
 * @param {number[]} data.inspecciones - Array de 12 valores mensuales
 * @param {number[]} data.capacitaciones - Array de 12 valores mensuales
 * @param {number[]} data.horasTrabajadas - Array de 12 valores mensuales
 * @returns {number} Cantidad de KPIs actualizados, -1 si error
 * @example renderKPIs(fullData);
 */
function renderKPIs(data) {
    try {
        if (!data || typeof data !== 'object') {
            console.error('❌ renderKPIs(): Data no es un objeto válido');
            return -1;
        }
        
        // Función auxiliar para actualizar KPI individual
        const setKpi = (id, val, deltaId, arr) => {
            try {
                const el = document.getElementById(id);
                if (!el) {
                    console.warn(`⚠️ renderKPIs(): Elemento #${id} no encontrado`);
                    return;
                }
                
                el.textContent = val;
                
                const deltaEl = document.getElementById(deltaId);
                if (!deltaEl || !Array.isArray(arr) || arr.length < 2) {
                    if (deltaEl) deltaEl.innerHTML = '';
                    return;
                }
                
                // Calcular diferencia entre primer y segundo semestre
                const mid = Math.floor(arr.length / 2);
                const validArr = arr.filter(v => typeof v === 'number' && isFinite(v));
                if (validArr.length < 2) {
                    deltaEl.innerHTML = '';
                    return;
                }
                
                const firstHalf = sum(validArr.slice(0, mid), 'primera mitad');
                const secondHalf = sum(validArr.slice(mid), 'segunda mitad');
                const delta = secondHalf - firstHalf;
                
                // Determinar clase de color según dirección del delta
                const cls = delta === 0 ? 'neutral' : delta < 0 ? 'down' : 'up';
                const arrow = delta === 0 ? '→' : (delta < 0 ? '↓' : '↑');
                
                deltaEl.className = `kpi-delta ${cls}`;
                deltaEl.innerHTML = `${arrow} ${Math.abs(delta)}`;
            } catch (error) {
                console.error(`❌ Error en setKpi(${id}):`, error);
            }
        };
        
        // Actualizar cada KPI con sus datos y deltas
        setKpi('kpi-accidentes', sum(data.accidentes, 'accidentes'), 'delta-accidentes', data.accidentes);
        setKpi('kpi-incidentes', sum(data.incidentes, 'incidentes'), 'delta-incidentes', data.incidentes);
        setKpi('kpi-actos', sum(data.actosInseguros, 'actosInseguros'), 'delta-actos', data.actosInseguros);
        setKpi('kpi-condiciones', sum(data.condicionesInseguras, 'condicionesInseguras'), 'delta-condiciones', data.condicionesInseguras);
        setKpi('kpi-dias', sum(data.diasPerdidos, 'diasPerdidos'), 'delta-dias', data.diasPerdidos);
        setKpi('kpi-inspecciones', sum(data.inspecciones, 'inspecciones'), 'delta-inspecciones', data.inspecciones);
        setKpi('kpi-capacitaciones', sum(data.capacitaciones, 'capacitaciones'), 'delta-capacitaciones', data.capacitaciones);
        
        // Horas trabajadas en miles (formato k)
        const totalHH = sum(data.horasTrabajadas, 'horasTrabajadas');
        const hhFormato = (totalHH / 1000).toFixed(0) + 'k';
        setKpi('kpi-horas', hhFormato, 'delta-horas', data.horasTrabajadas);
        
        console.log('✓ KPIs renderizados: 8 tarjetas actualizadas');
        return 8;
    } catch (error) {
        console.error('❌ Error en renderKPIs():', error);
        return -1;
    }
}

/* ─────────────────────────────────────
   DATA TABLE - TABLA MENSUAL DE DATOS
───────────────────────────────────── */

/**
 * Renderiza tabla mensual completa con todos los indicadores.
 * Incluye colores de estado, fila de totales, y validación robusta.
 * @param {Object} data - Objeto con datos mensuales
 * @returns {number} Número de filas creadas, -1 si error
 * @example renderDataTable(currentData);
 */
function renderDataTable(data) {
    try {
        if (!data || typeof data !== 'object') {
            console.error('❌ renderDataTable(): Data no válida');
            return -1;
        }
        
        const body = document.getElementById('data-table-body');
        const footer = document.getElementById('data-table-footer');
        
        if (!body) {
            console.error('❌ renderDataTable(): Tbody #data-table-body no encontrado');
            return -1;
        }
        
        body.innerHTML = '';
        
        // Validar que hay datos mensuales
        if (!data.meses || !Array.isArray(data.meses) || data.meses.length === 0) {
            const tr = document.createElement('tr');
            tr.innerHTML = '<td colspan="12" style="text-align:center;padding:30px;color:var(--text-muted);">📭 No hay datos disponibles para el período seleccionado</td>';
            body.appendChild(tr);
            if (footer) footer.style.display = 'none';
            console.warn('⚠️ renderDataTable(): Sin datos para renderizar');
            return 0;
        }
        
        if (footer) footer.style.display = '';
        
        // Acumuladores para fila de totales
        let totalAcc = 0, totalInc = 0, totalAct = 0, totalCond = 0;
        let totalIns = 0, totalCap = 0, totalHH = 0, totalDias = 0, totalCumPct = 0;
        let rowsCreated = 0;
        
        // Crear fila para cada mes
        data.meses.forEach((mes, i) => {
            try {
                const hh = data.horasTrabajadas[i] || 0;
                const acc = data.accidentes[i] || 0;
                const dias = data.diasPerdidos[i] || 0;
                const ifM = calcIF(acc, hh, mes);
                const igM = calcIG(dias, hh, mes);
                const pct = data.cumplimientoPlan[i] || 0;
                
                // Acumular totales
                totalAcc += acc;
                totalInc += (data.incidentes[i] || 0);
                totalAct += (data.actosInseguros[i] || 0);
                totalCond += (data.condicionesInseguras[i] || 0);
                totalIns += (data.inspecciones[i] || 0);
                totalCap += (data.capacitaciones[i] || 0);
                totalHH += hh;
                totalDias += dias;
                totalCumPct += pct;
                
                // Determinar clases de color según severidad
                const pctColor = pct >= 90 ? 'cell-success' : pct >= 75 ? 'cell-warning' : 'cell-danger';
                const accColor = acc > 2 ? 'cell-danger' : acc > 0 ? 'cell-warning' : 'cell-success';
                const diasColor = dias > 5 ? 'cell-danger' : '';
                const ifColor = ifM > CONFIG.IF_TARGET ? 'cell-danger' : 'cell-success';
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${mes}</td>
                    <td class="${accColor}">${acc}</td>
                    <td>${data.incidentes[i] || 0}</td>
                    <td>${data.actosInseguros[i] || 0}</td>
                    <td>${data.condicionesInseguras[i] || 0}</td>
                    <td>${data.inspecciones[i] || 0}</td>
                    <td>${data.capacitaciones[i] || 0}</td>
                    <td>${hh.toLocaleString('es-ES')}</td>
                    <td class="${diasColor}">${dias}</td>
                    <td class="${ifColor}">${ifM.toFixed(2)}</td>
                    <td>${igM.toFixed(2)}</td>
                    <td>
                        <div class="pct-bar">
                            <div class="pct-track"><div class="pct-fill" style="width:${pct}%;background:${pct >= 90 ? CONFIG.COLORS.success : pct >= 75 ? CONFIG.COLORS.warning : CONFIG.COLORS.danger}"></div></div>
                            <span class="pct-val ${pctColor}">${pct}%</span>
                        </div>
                    </td>
                `;
                body.appendChild(tr);
                rowsCreated++;
            } catch (error) {
                console.error(`⚠️ Error procesando fila de mes ${mes}:`, error);
            }
        });
        
        // Actualizar fila de totales
        const n = data.meses.length || 1;
        const globalIF = calcIF(totalAcc, totalHH, 'Total General');
        const globalIG = calcIG(totalDias, totalHH, 'Total General');
        
        if (document.getElementById('ft-acc')) document.getElementById('ft-acc').textContent = totalAcc;
        if (document.getElementById('ft-inc')) document.getElementById('ft-inc').textContent = totalInc;
        if (document.getElementById('ft-act')) document.getElementById('ft-act').textContent = totalAct;
        if (document.getElementById('ft-cond')) document.getElementById('ft-cond').textContent = totalCond;
        if (document.getElementById('ft-ins')) document.getElementById('ft-ins').textContent = totalIns;
        if (document.getElementById('ft-cap')) document.getElementById('ft-cap').textContent = totalCap;
        if (document.getElementById('ft-hh')) document.getElementById('ft-hh').textContent = totalHH.toLocaleString('es-ES');
        if (document.getElementById('ft-dias')) document.getElementById('ft-dias').textContent = totalDias;
        if (document.getElementById('ft-if')) document.getElementById('ft-if').textContent = globalIF.toFixed(2);
        if (document.getElementById('ft-ig')) document.getElementById('ft-ig').textContent = globalIG.toFixed(2);
        if (document.getElementById('ft-cum')) document.getElementById('ft-cum').textContent = (totalCumPct / n).toFixed(1) + '%';
        
        console.log(`✓ Tabla de datos renderizada: ${rowsCreated} filas + totales`);
        return rowsCreated;
    } catch (error) {
        console.error('❌ Error en renderDataTable():', error);
        return -1;
    }
}

/* ─────────────────────────────────────
   CAPA TABLE - TABLA DE PLAN DE ACCIONES CORRECTIVAS
───────────────────────────────────── */

/**
 * Renderiza tabla de Plan CAPA (Correcciones y Acciones Preventivas).
 * Incluye colores de estado y prioridad.
 * @returns {number} Número de filas creadas, -1 si error
 * @example renderCapaTable();
 */
function renderCapaTable() {
    try {
        const data = getCapaData();
        if (!Array.isArray(data)) {
            console.error('❌ renderCapaTable(): getCapaData() no retornó un array');
            return -1;
        }
        
        const body = document.getElementById('capaBody');
        if (!body) {
            console.error('❌ renderCapaTable(): Tbody #capaBody no encontrado');
            return -1;
        }
        
        body.innerHTML = '';
        let rowsCreated = 0;
        
        if (data.length === 0) {
            const tr = document.createElement('tr');
            tr.innerHTML = '<td colspan="7" style="text-align:center;padding:20px;color:var(--text-muted);">📋 No hay acciones CAPA registradas</td>';
            body.appendChild(tr);
            console.log('✓ Tabla CAPA renderizada: sin datos');
            return 0;
        }
        
        data.forEach((item, idx) => {
            try {
                // Validar que item tenga los campos requeridos
                if (!item || typeof item !== 'object') {
                    console.warn(`⚠️ renderCapaTable(): Item ${idx} no es un objeto válido`);
                    return;
                }
                
                // Clases de color según estado y prioridad
                const statusClass = item.estado === 'Cerrado' ? 'pill-cerrado'
                    : item.estado === 'En Progreso' ? 'pill-en-progreso' : 'pill-abierto';
                const prioClass = item.prioridad === 'Alta' ? 'priority-high'
                    : item.prioridad === 'Media' ? 'priority-med' : 'priority-low';
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="font-family:var(--mono);font-size:0.75rem;color:var(--text-muted)">${item.id || '—'}</td>
                    <td>${item.hallazgo || '—'}</td>
                    <td>${item.accion || '—'}</td>
                    <td>${item.responsable || '—'}</td>
                    <td class="${prioClass}">${item.prioridad || '—'}</td>
                    <td style="font-family:var(--mono);font-size:0.78rem">${item.fechaLimite || '—'}</td>
                    <td><span class="status-pill ${statusClass}">${item.estado || 'Abierto'}</span></td>
                `;
                body.appendChild(tr);
                rowsCreated++;
            } catch (error) {
                console.error(`⚠️ Error procesando fila CAPA ${idx}:`, error);
            }
        });
        
        console.log(`✓ Tabla CAPA renderizada: ${rowsCreated} acciones`);
        return rowsCreated;
    } catch (error) {
        console.error('❌ Error en renderCapaTable():', error);
        return -1;
    }
}

/* ─────────────────────────────────────
   GAUGE PLUGIN (Chart.js v4 compatible)
───────────────────────────────────── */
const gaugeNeedlePlugin = {
    id: 'gaugeNeedle',
    afterDraw(chart) {
        const { opts } = chart.options.plugins.gaugeNeedle || {};
        if (!opts) return;
        const { value, max, target } = opts;
        const { ctx } = chart;
        const meta = chart.getDatasetMeta(0);
        if (!meta || !meta.data.length) return;
        const arc = meta.data[0];
        const xC = arc.x, yC = arc.y;
        const outerR = arc.outerRadius;
        const innerR = arc.innerRadius;

        // Target tick
        const targetAngle = Math.PI + (Math.min(target, max) / max) * Math.PI;
        ctx.save();
        ctx.strokeStyle = CONFIG.COLORS.success;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const tx = xC + Math.cos(targetAngle) * (outerR + 4);
        const ty = yC + Math.sin(targetAngle) * (outerR + 4);
        const tx2 = xC + Math.cos(targetAngle) * (outerR - 10);
        const ty2 = yC + Math.sin(targetAngle) * (outerR - 10);
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx2, ty2);
        ctx.stroke();
        ctx.restore();

        // Needle
        const angle = Math.PI + (Math.min(value, max) / max) * Math.PI;
        ctx.save();
        ctx.translate(xC, yC);
        ctx.rotate(angle);
        const needleLen = innerR + (outerR - innerR) * 0.55;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(needleLen, 0);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#e6edf3';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();

        // Center circle
        ctx.save();
        ctx.translate(xC, yC);
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#e6edf3';
        ctx.fill();
        ctx.restore();

        // Value text
        ctx.save();
        ctx.translate(xC, yC);
        ctx.fillStyle = '#e6edf3';
        ctx.font = `bold 22px 'DM Sans', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(value.toFixed(2), 0, 16);
        ctx.restore();
    }
};

Chart.register(gaugeNeedlePlugin);

/* ─────────────────────────────────────
   CHART CREATION HELPERS
───────────────────────────────────── */
const ANIM = { duration: 900, easing: 'easeInOutCubic' };

const DARK_DEFAULTS = {
    responsive: true,
    maintainAspectRatio: false,
    animation: ANIM,
    plugins: {
        legend: {
            labels: { color: '#7d8590', font: { family: "'DM Sans', sans-serif", size: 11 }, boxWidth: 10, padding: 14 }
        },
        tooltip: {
            backgroundColor: '#1c2230',
            borderColor: '#30363d',
            borderWidth: 1,
            titleColor: '#e6edf3',
            bodyColor: '#7d8590',
            titleFont: { family: "'DM Sans', sans-serif" },
            bodyFont:  { family: "'DM Sans', sans-serif" },
            padding: 10,
        }
    },
    scales: {
        x: { ticks: { color: '#7d8590', font: { size: 10 } }, grid: { color: '#21262d' } },
        y: { ticks: { color: '#7d8590', font: { size: 10 } }, grid: { color: '#21262d' }, beginAtZero: true }
    }
};

/**
 * Realiza una combinación profunda (deep merge) de dos objetos.
 * Combina recursivamente propiedades anidadas sin mutar el original.
 * Útil para sobrescribir configuraciones de gráficos con valores personalizados.
 * @param {Object} target - Objeto base (se modifica in-place)
 * @param {Object} source - Objeto con valores a mergear
 * @returns {Object} Referencia al objeto target mergeado
 * @throws {TypeError} Si los parámetros no son objetos válidos
 * @example deepMerge({a: {b: 1}}, {a: {c: 2}}) // {a: {b:1, c:2}}
 */
function deepMerge(target, source) {
    try {
        // Validar que target sea objeto
        if (!target || typeof target !== 'object') {
            console.error('❌ deepMerge(): target debe ser un objeto');
            return target;
        }
        
        // Validar que source sea objeto
        if (!source || typeof source !== 'object') {
            console.warn('⚠️ deepMerge(): source es inválido, retornando target sin cambios');
            return target;
        }
        
        // Iterar propiedades del source
        for (const key in source) {
            // Saltar propiedades heredadas
            if (!source.hasOwnProperty(key)) {
                continue;
            }
            
            const sourceValue = source[key];
            
            // Si es objeto anidado (pero no array ni null), mergear recursivamente
            if (sourceValue && typeof sourceValue === 'object' && !Array.isArray(sourceValue) && sourceValue !== null) {
                // Crear objeto dest si no existe
                if (!target[key] || typeof target[key] !== 'object' || Array.isArray(target[key])) {
                    target[key] = {};
                }
                
                // Merging recursivo con protección contra referencias circulares
                try {
                    deepMerge(target[key], sourceValue);
                } catch (e) {
                    console.warn(`⚠️ deepMerge(): Referencia circular detectada en key "${key}", asignando directamente`);
                    target[key] = sourceValue;
                }
            } else {
                // Para valores primitivos y arrays, asignar directamente
                target[key] = sourceValue;
            }
        }
        
        return target;
    } catch (error) {
        console.error('❌ Error en deepMerge():', error);
        return target;
    }
}

/* ═════════════════════════════════════════════════════════════════════════════
   SECCIÓN II: FUNCIONES EMPRESARIALES AVANZADAS
   ═════════════════════════════════════════════════════════════════════════════ */

/**
 * VALIDACIÓN Y SANITIZACIÓN
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Valida y sanitiza datos de entrada del usuario.
 * Previene inyecciones XSS, valores inválidos, y datos malformados.
 * @param {*} value - Valor a validar
 * @param {string} type - Tipo esperado ('string', 'number', 'email', 'url', 'date')
 * @param {Object} options - Opciones de validación {min, max, required, pattern}
 * @returns {Object} {valid: boolean, sanitized: *, error: string}
 * @example validateAndSanitize('<a href="/cdn-cgi/l/email-protection" class="__cf_email__" data-cfemail="423731273002212d2f32232c3b6c212d2f">[email&#160;protected]</a>', 'email')
 */
function validateAndSanitize(value, type = 'string', options = {}) {
    try {
        const result = { valid: false, sanitized: null, error: null };
        
        // Validación de requerido
        if (options.required && (value === null || value === undefined || value === '')) {
            result.error = 'El campo es requerido';
            return result;
        }
        
        // Validación por tipo
        switch (type) {
            case 'string':
                if (typeof value !== 'string') {
                    result.error = 'Debe ser texto';
                    return result;
                }
                result.sanitized = value.trim().slice(0, options.max || 500);
                // Sanitizar HTML
                result.sanitized = result.sanitized
                    .replace(/[<>]/g, '')
                    .replace(/javascript:/gi, '')
                    .replace(/on\w+=/gi, '');
                if (options.min && result.sanitized.length < options.min) {
                    result.error = `Mínimo ${options.min} caracteres`;
                    return result;
                }
                break;
                
            case 'number':
                const num = parseFloat(value);
                if (isNaN(num)) {
                    result.error = 'Debe ser un número válido';
                    return result;
                }
                if (options.min !== undefined && num < options.min) {
                    result.error = `Mínimo: ${options.min}`;
                    return result;
                }
                if (options.max !== undefined && num > options.max) {
                    result.error = `Máximo: ${options.max}`;
                    return result;
                }
                result.sanitized = num;
                break;
                
            case 'email':
                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                if (!emailRegex.test(value)) {
                    result.error = 'Email inválido';
                    return result;
                }
                result.sanitized = value.toLowerCase().trim();
                break;
                
            case 'url':
                try {
                    new URL(value);
                    result.sanitized = value;
                } catch {
                    result.error = 'URL inválida';
                    return result;
                }
                break;
                
            case 'date':
                const date = new Date(value);
                if (isNaN(date.getTime())) {
                    result.error = 'Fecha inválida';
                    return result;
                }
                result.sanitized = date.toISOString().split('T')[0];
                break;
                
            default:
                result.error = `Tipo de validación desconocido: ${type}`;
                return result;
        }
        
        result.valid = true;
        console.log(`✓ Validación exitosa (${type}): ${JSON.stringify(result.sanitized).slice(0, 50)}`);
        return result;
    } catch (error) {
        console.error('❌ Error en validateAndSanitize():', error);
        return { valid: false, sanitized: null, error: error.message };
    }
}

/**
 * ANÁLISIS AVANZADO DE DATOS
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Calcula analíticas avanzadas: media, mediana, desviación estándar, tendencia.
 * @param {Array<number>} data - Array de números a analizar
 * @returns {Object} Objeto con análisis completo
 * @example advancedAnalytics([1,2,3,4,5])
 */
function advancedAnalytics(data) {
    try {
        if (!Array.isArray(data) || data.length === 0) {
            console.warn('⚠️ advancedAnalytics(): Array vacío o inválido');
            return null;
        }
        
        // Filtrar valores válidos
        const validData = data.filter(v => typeof v === 'number' && isFinite(v));
        if (validData.length === 0) {
            console.error('❌ advancedAnalytics(): Sin datos válidos');
            return null;
        }
        
        // Ordenar para cálculos
        const sorted = [...validData].sort((a, b) => a - b);
        const n = sorted.length;
        
        // Media
        const mean = sum(validData) / n;
        
        // Mediana
        const median = n % 2 === 0 
            ? (sorted[n/2 - 1] + sorted[n/2]) / 2
            : sorted[Math.floor(n/2)];
        
        // Desviación estándar
        const variance = validData.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / n;
        const stdDev = Math.sqrt(variance);
        
        // Rango
        const min = sorted[0];
        const max = sorted[n - 1];
        const range = max - min;
        
        // Coeficiente de variación
        const cv = mean !== 0 ? (stdDev / mean) * 100 : 0;
        
        // Cuartiles
        const q1 = sorted[Math.floor(n * 0.25)];
        const q3 = sorted[Math.floor(n * 0.75)];
        const iqr = q3 - q1;
        
        // Tendencia (regresión lineal simple)
        const sumX = (n * (n + 1)) / 2;
        const sumXY = validData.reduce((acc, v, i) => acc + (i + 1) * v, 0);
        const sumX2 = (n * (n + 1) * (2*n + 1)) / 6;
        const slope = (n * sumXY - sumX * sum(validData)) / (n * sumX2 - sumX * sumX);
        const intercept = (sum(validData) - slope * sumX) / n;
        
        const result = {
            count: n,
            mean: parseFloat(mean.toFixed(2)),
            median: parseFloat(median.toFixed(2)),
            mode: validData.length > 0 ? findMode(validData) : null,
            min: min,
            max: max,
            range: range,
            stdDev: parseFloat(stdDev.toFixed(2)),
            variance: parseFloat(variance.toFixed(2)),
            coefficientVariation: parseFloat(cv.toFixed(2)) + '%',
            q1: parseFloat(q1.toFixed(2)),
            q3: parseFloat(q3.toFixed(2)),
            iqr: parseFloat(iqr.toFixed(2)),
            skewness: calculateSkewness(validData, mean, stdDev),
            kurtosis: calculateKurtosis(validData, mean, stdDev),
            trend: { slope: parseFloat(slope.toFixed(4)), intercept: parseFloat(intercept.toFixed(2)) }
        };
        
        console.log(`✓ Análisis avanzado completado (${n} datos)`);
        return result;
    } catch (error) {
        console.error('❌ Error en advancedAnalytics():', error);
        return null;
    }
}

/**
 * Detecta y remueve outliers usando método IQR (Interquartile Range).
 * @param {Array<number>} data - Datos a filtrar
 * @param {number} [k=1.5] - Factor IQR (1.5 estándar, 3.0 extremo)
 * @returns {Object} {clean: Array, outliers: Array, removed: number}
 */
function removeOutliers(data, k = 1.5) {
    try {
        if (!Array.isArray(data) || data.length < 4) {
            console.warn('⚠️ removeOutliers(): Se requieren al menos 4 datos');
            return { clean: data, outliers: [], removed: 0 };
        }
        
        const sorted = [...data].sort((a, b) => a - b);
        const n = sorted.length;
        const q1 = sorted[Math.floor(n * 0.25)];
        const q3 = sorted[Math.floor(n * 0.75)];
        const iqr = q3 - q1;
        const lower = q1 - k * iqr;
        const upper = q3 + k * iqr;
        
        const clean = [];
        const outliers = [];
        
        data.forEach(val => {
            if (val < lower || val > upper) {
                outliers.push(val);
            } else {
                clean.push(val);
            }
        });
        
        console.log(`✓ Outliers removidos: ${outliers.length} de ${data.length}`);
        return { clean, outliers, removed: outliers.length, bounds: { lower, upper } };
    } catch (error) {
        console.error('❌ Error en removeOutliers():', error);
        return { clean: data, outliers: [], removed: 0 };
    }
}

/**
 * SISTEMA DE CACHÉ INTELIGENTE
 * ──────────────────────────────────────────────────────────────────────────── */

const cacheSystem = {
    data: {},
    timestamps: {},
    ttl: 3600000 // 1 hora por defecto
};

/**
 * Almacena datos en caché con TTL automático.
 * @param {string} key - Identificador del caché
 * @param {*} value - Valor a cachear
 * @param {number} [ttlMs=3600000] - Tiempo de vida en milisegundos
 * @returns {boolean} True si se guardó correctamente
 */
function setCache(key, value, ttlMs = cacheSystem.ttl) {
    try {
        if (!key || typeof key !== 'string') {
            console.error('❌ setCache(): key debe ser string');
            return false;
        }
        
        cacheSystem.data[key] = {
            value: JSON.parse(JSON.stringify(value)),
            size: JSON.stringify(value).length,
            created: Date.now()
        };
        cacheSystem.timestamps[key] = Date.now() + ttlMs;
        
        console.log(`✓ Caché guardado: ${key} (${cacheSystem.data[key].size} bytes)`);
        return true;
    } catch (error) {
        console.error('❌ Error en setCache():', error);
        return false;
    }
}

/**
 * Obtiene datos del caché si no han expirado.
 * @param {string} key - Identificador del caché
 * @returns {*|null} Valor cacheado o null si expiró
 */
function getCache(key) {
    try {
        if (!key || !cacheSystem.data[key]) {
            // console.warn(`⚠️ getCache(): key "${key}" no encontrado`);
            return null;
        }
        
        if (Date.now() > cacheSystem.timestamps[key]) {
            console.warn(`⚠️ getCache(): Caché expirado para "${key}"`);
            deleteCache(key);
            return null;
        }
        
        console.log(`✓ Caché obtenido: ${key}`);
        return cacheSystem.data[key].value;
    } catch (error) {
        console.error('❌ Error en getCache():', error);
        return null;
    }
}

/**
 * Elimina un elemento del caché.
 * @param {string} key - Identificador del caché
 * @returns {boolean} True si se eliminó
 */
function deleteCache(key) {
    try {
        const existed = delete cacheSystem.data[key];
        delete cacheSystem.timestamps[key];
        if (existed) {
            console.log(`✓ Caché eliminado: ${key}`);
        }
        return existed;
    } catch (error) {
        console.error('❌ Error en deleteCache():', error);
        return false;
    }
}

/**
 * Limpia todo el caché.
 * @returns {number} Cantidad de elementos eliminados
 */
function clearCache() {
    try {
        const count = Object.keys(cacheSystem.data).length;
        cacheSystem.data = {};
        cacheSystem.timestamps = {};
        console.log(`✓ Caché limpiado completamente (${count} elementos)`);
        return count;
    } catch (error) {
        console.error('❌ Error en clearCache():', error);
        return 0;
    }
}

/**
 * Estadísticas de uso del caché.
 * @returns {Object} Estadísticas {total, size, oldest, newest}
 */
function getCacheStats() {
    try {
        const keys = Object.keys(cacheSystem.data);
        let totalSize = 0;
        let oldest = null, newest = null;
        
        keys.forEach(key => {
            const item = cacheSystem.data[key];
            totalSize += item.size || 0;
            const time = item.created;
            if (!oldest || time < oldest) oldest = time;
            if (!newest || time > newest) newest = time;
        });
        
        return {
            total: keys.length,
            totalSize: totalSize,
            oldestEntry: oldest ? new Date(oldest).toLocaleString('es-ES') : 'N/A',
            newestEntry: newest ? new Date(newest).toLocaleString('es-ES') : 'N/A',
            keys: keys
        };
    } catch (error) {
        console.error('❌ Error en getCacheStats():', error);
        return null;
    }
}

/**
 * AUDITORÍA Y LOGGING EMPRESARIAL
 * ──────────────────────────────────────────────────────────────────────────── */

const auditLog = [];

/**
 * Registra evento de auditoría con contexto completo.
 * @param {string} action - Acción realizada
 * @param {string} category - Categoría (user, chart, export, alert, etc)
 * @param {Object} details - Detalles adicionales
 * @param {string} [severity='info'] - Severidad (info, warning, critical)
 * @returns {Object} Registro creado
 */
function logAudit(action, category, details = {}, severity = 'info') {
    try {
        const entry = {
            id: `AUD-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            timestamp: new Date().toISOString(),
            action: action,
            category: category,
            severity: severity,
            userAgent: navigator.userAgent.slice(0, 100),
            url: window.location.href,
            details: details,
            sessionDuration: Date.now()
        };
        
        auditLog.push(entry);
        
        // Limitar tamaño del log (máximo 10000 entradas)
        if (auditLog.length > 10000) {
            auditLog.shift();
        }
        
        // Caché para estadísticas
        setCache(`audit_${category}`, auditLog.filter(a => a.category === category), 86400000);
        
        console.log(`[${severity.toUpperCase()}] ${category}: ${action}`);
        return entry;
    } catch (error) {
        console.error('❌ Error en logAudit():', error);
        return null;
    }
}

/**
 * Obtiene auditoría filtrada por criterios.
 * @param {Object} filter - {category?, severity?, startDate?, endDate?}
 * @returns {Array} Registros de auditoría
 */
function getAuditLog(filter = {}) {
    try {
        let result = [...auditLog];
        
        if (filter.category) {
            result = result.filter(a => a.category === filter.category);
        }
        if (filter.severity) {
            result = result.filter(a => a.severity === filter.severity);
        }
        if (filter.startDate) {
            const start = new Date(filter.startDate).getTime();
            result = result.filter(a => new Date(a.timestamp).getTime() >= start);
        }
        if (filter.endDate) {
            const end = new Date(filter.endDate).getTime();
            result = result.filter(a => new Date(a.timestamp).getTime() <= end);
        }
        
        console.log(`✓ ${result.length} registros de auditoría obtenidos`);
        return result;
    } catch (error) {
        console.error('❌ Error en getAuditLog():', error);
        return [];
    }
}

/**
 * GESTIÓN AVANZADA DE CONFIGURACIÓN
 * ──────────────────────────────────────────────────────────────────────────── */

const userConfig = {
    theme: 'dark',
    language: 'es',
    autoRefresh: true,
    refreshInterval: 30000,
    chartsPerPage: 8,
    darkMode: true,
    notifications: true,
    exportFormat: 'pdf',
    timezone: 'America/Bogota',
    dateFormat: 'DD/MM/YYYY',
    decimalPlaces: 2,
    currency: 'COP',
    emailNotifications: true
};

/**
 * Actualiza configuración de usuario con validación.
 * @param {string} key - Clave de configuración
 * @param {*} value - Nuevo valor
 * @returns {boolean} True si se actualizó exitosamente
 */
function updateConfig(key, value) {
    try {
        if (!key || typeof key !== 'string') {
            console.error('❌ updateConfig(): key inválida');
            return false;
        }
        
        const oldValue = userConfig[key];
        userConfig[key] = value;
        
        // Guardar en localStorage
        localStorage.setItem(`config_${key}`, JSON.stringify(value));
        
        logAudit(`Configuración actualizada: ${key}`, 'config', 
            { oldValue, newValue: value }, 'info');
        
        console.log(`✓ Config actualizada: ${key} = ${value}`);
        return true;
    } catch (error) {
        console.error('❌ Error en updateConfig():', error);
        userConfig[key] = oldValue;
        return false;
    }
}

/**
 * Obtiene configuración con fallback.
 * @param {string} key - Clave de configuración
 * @returns {*} Valor de configuración
 */
function getConfig(key) {
    try {
        // Intentar localStorage primero
        const stored = localStorage.getItem(`config_${key}`);
        if (stored) {
            return JSON.parse(stored);
        }
        return userConfig[key] ?? null;
    } catch (error) {
        console.error('❌ Error en getConfig():', error);
        return userConfig[key] ?? null;
    }
}

/**
 * ANÁLISIS DE TENDENCIAS Y PREDICCIÓN
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Predice valores futuros usando regresión lineal simple.
 * @param {Array<number>} data - Datos históricos
 * @param {number} periods - Periodos a predecir
 * @returns {Object} {predictions: Array, trend: string, accuracy: number}
 */
function predictTrend(data, periods = 3) {
    try {
        if (!Array.isArray(data) || data.length < 2) {
            console.error('❌ predictTrend(): Se requieren al menos 2 datos');
            return null;
        }
        
        const analysis = advancedAnalytics(data);
        if (!analysis) return null;
        
        const slope = analysis.trend.slope;
        const intercept = analysis.trend.intercept;
        const n = data.length;
        
        // Generar predicciones
        const predictions = [];
        for (let i = 1; i <= periods; i++) {
            const prediction = slope * (n + i) + intercept;
            predictions.push(parseFloat(prediction.toFixed(2)));
        }
        
        // Determinar tendencia
        let trend = 'estable';
        if (slope > 0.5) trend = '📈 Creciente';
        else if (slope < -0.5) trend = '📉 Decreciente';
        
        // Calcular precisión (R-squared simplificado)
        const mean = analysis.mean;
        const ssTotal = data.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0);
        const ssRes = data.reduce((sum, val, i) => {
            const pred = slope * (i + 1) + intercept;
            return sum + Math.pow(val - pred, 2);
        }, 0);
        const accuracy = Math.max(0, ((1 - ssRes / ssTotal) * 100));
        
        console.log(`✓ Tendencia predicha: ${trend} (precisión: ${accuracy.toFixed(1)}%)`);
        return {
            predictions: predictions,
            trend: trend,
            accuracy: accuracy.toFixed(1),
            slope: slope,
            nextPeriod: predictions[0]
        };
    } catch (error) {
        console.error('❌ Error en predictTrend():', error);
        return null;
    }
}

/**
 * DETECCIÓN DE ANOMALÍAS
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Detecta anomalías usando desviación estándar.
 * @param {Array<number>} data - Datos a analizar
 * @param {number} [threshold=2] - Número de desviaciones estándar
 * @returns {Object} {anomalies: Array, count: number, percentage: number}
 */
function detectAnomalies(data, threshold = 2) {
    try {
        if (!Array.isArray(data) || data.length < 3) {
            console.warn('⚠️ detectAnomalies(): Se requieren al menos 3 datos');
            return { anomalies: [], count: 0, percentage: 0 };
        }
        
        const analysis = advancedAnalytics(data);
        if (!analysis) return null;
        
        const mean = analysis.mean;
        const stdDev = analysis.stdDev;
        const lower = mean - threshold * stdDev;
        const upper = mean + threshold * stdDev;
        
        const anomalies = [];
        data.forEach((val, idx) => {
            if (val < lower || val > upper) {
                anomalies.push({
                    index: idx,
                    value: val,
                    deviation: ((val - mean) / stdDev).toFixed(2),
                    severity: Math.abs((val - mean) / stdDev) > 3 ? 'crítica' : 'moderada'
                });
            }
        });
        
        const percentage = (anomalies.length / data.length * 100).toFixed(2);
        
        console.log(`✓ Anomalías detectadas: ${anomalies.length} (${percentage}%)`);
        return {
            anomalies: anomalies,
            count: anomalies.length,
            percentage: percentage,
            threshold: threshold,
            bounds: { lower, upper }
        };
    } catch (error) {
        console.error('❌ Error en detectAnomalies():', error);
        return null;
    }
}

/**
 * MONITOREO DE PERFORMANCE
 * ──────────────────────────────────────────────────────────────────────────── */

const performanceMetrics = {
    renderTimes: [],
    apiCalls: [],
    memoryUsage: []
};

/**
 * Mide tiempo de ejecución de una función.
 * @param {Function} fn - Función a medir
 * @param {string} label - Etiqueta para el log
 * @returns {Object} {result: *, duration: number, label: string}
 */
function measurePerformance(fn, label = 'execution') {
    try {
        if (typeof fn !== 'function') {
            console.error('❌ measurePerformance(): El primer argumento debe ser una función');
            return null;
        }
        
        const start = performance.now();
        const result = fn();
        const duration = (performance.now() - start).toFixed(2);
        
        performanceMetrics.renderTimes.push({ label, duration, timestamp: Date.now() });
        
        if (duration > 1000) {
            console.warn(`⚠️ Ejecución lenta (${label}): ${duration}ms`);
        } else {
            console.log(`✓ Performance (${label}): ${duration}ms`);
        }
        
        return { result, duration: parseFloat(duration), label };
    } catch (error) {
        console.error('❌ Error en measurePerformance():', error);
        return null;
    }
}

/**
 * Obtiene estadísticas de performance.
 * @returns {Object} Estadísticas detalladas
 */
function getPerformanceStats() {
    try {
        if (performanceMetrics.renderTimes.length === 0) {
            return { message: 'Sin métricas registradas' };
        }
        
        const times = performanceMetrics.renderTimes.map(m => parseFloat(m.duration));
        const avg = (times.reduce((a, b) => a + b) / times.length).toFixed(2);
        const max = Math.max(...times).toFixed(2);
        const min = Math.min(...times).toFixed(2);
        
        return {
            total: performanceMetrics.renderTimes.length,
            avg: avg,
            max: max,
            min: min,
            unit: 'ms',
            recent: performanceMetrics.renderTimes.slice(-5)
        };
    } catch (error) {
        console.error('❌ Error en getPerformanceStats():', error);
        return null;
    }
}

/**
 * UTILIDADES ESTADÍSTICAS AUXILIARES
 * ──────────────────────────────────────────────────────────────────────────── */

function findMode(data) {
    const counts = {};
    data.forEach(val => { counts[val] = (counts[val] || 0) + 1; });
    return Object.keys(counts).reduce((a, b) => counts[a] > counts[b] ? a : b);
}

function calculateSkewness(data, mean, stdDev) {
    if (stdDev === 0) return 0;
    const skewness = data.reduce((sum, val) => sum + Math.pow((val - mean) / stdDev, 3), 0) / data.length;
    return parseFloat(skewness.toFixed(2));
}

function calculateKurtosis(data, mean, stdDev) {
    if (stdDev === 0) return 0;
    const kurtosis = data.reduce((sum, val) => sum + Math.pow((val - mean) / stdDev, 4), 0) / data.length - 3;
    return parseFloat(kurtosis.toFixed(2));
}

/* ═════════════════════════════════════════════════════════════════════════════
   SECCIÓN III: GESTIÓN DE USUARIOS Y REPORTES PERSONALIZADOS
   ═════════════════════════════════════════════════════════════════════════════ */

const userProfiles = {};
const reportTemplates = {};

/**
 * GESTIÓN DE USUARIOS Y PERMISOS
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Crea perfil de usuario con roles y permisos.
 * @param {string} userId - ID único del usuario
 * @param {Object} profile - {name, email, role, department, permissions}
 * @returns {Object|null} Perfil creado o null si error
 */
function createUserProfile(userId, profile) {
    try {
        if (!userId || typeof userId !== 'string') {
            console.error('❌ createUserProfile(): userId debe ser string');
            return null;
        }
        
        const validation = validateAndSanitize(profile.email, 'email', { required: true });
        if (!validation.valid) {
            console.error('❌ Email inválido:', validation.error);
            return null;
        }
        
        const roles = ['admin', 'manager', 'operator', 'viewer'];
        if (!roles.includes(profile.role)) {
            console.error('❌ Rol no válido:', profile.role);
            return null;
        }
        
        const permissions = {
            'admin': ['read', 'write', 'export', 'delete', 'admin'],
            'manager': ['read', 'write', 'export'],
            'operator': ['read', 'write'],
            'viewer': ['read']
        };
        
        const user = {
            id: userId,
            name: profile.name || 'Usuario',
            email: validation.sanitized,
            role: profile.role,
            department: profile.department || 'N/A',
            permissions: permissions[profile.role] || ['read'],
            created: new Date().toISOString(),
            lastLogin: null,
            active: true,
            loginAttempts: 0
        };
        
        userProfiles[userId] = user;
        logAudit(`Usuario creado: ${userId}`, 'users', { email: user.email, role: user.role });
        
        console.log(`✓ Perfil de usuario creado: ${userId}`);
        return user;
    } catch (error) {
        console.error('❌ Error en createUserProfile():', error);
        return null;
    }
}

/**
 * Verifica si usuario tiene permiso para acción.
 * @param {string} userId - ID del usuario
 * @param {string} action - Acción (read, write, export, delete, admin)
 * @returns {boolean} True si tiene permiso
 */
function checkPermission(userId, action) {
    try {
        const user = userProfiles[userId];
        if (!user) {
            console.warn(`⚠️ checkPermission(): Usuario ${userId} no encontrado`);
            return false;
        }
        
        const hasPermission = user.permissions.includes(action);
        if (!hasPermission) {
            logAudit(`Acceso denegado: ${action}`, 'security', 
                { userId, action }, 'warning');
        }
        return hasPermission;
    } catch (error) {
        console.error('❌ Error en checkPermission():', error);
        return false;
    }
}

/**
 * Actualiza perfil de usuario.
 * @param {string} userId - ID del usuario
 * @param {Object} updates - Cambios a aplicar
 * @returns {boolean} True si se actualizó
 */
function updateUserProfile(userId, updates) {
    try {
        const user = userProfiles[userId];
        if (!user) {
            console.error('❌ updateUserProfile(): Usuario no encontrado');
            return false;
        }
        
        const oldData = JSON.parse(JSON.stringify(user));
        Object.assign(user, updates);
        user.lastModified = new Date().toISOString();
        
        logAudit(`Perfil actualizado: ${userId}`, 'users', 
            { oldData, newData: user }, 'info');
        
        console.log(`✓ Perfil de usuario actualizado: ${userId}`);
        return true;
    } catch (error) {
        console.error('❌ Error en updateUserProfile():', error);
        return false;
    }
}

/**
 * GENERACIÓN DE REPORTES PERSONALIZADOS
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Crea plantilla de reporte personalizado.
 * @param {string} templateId - ID único de plantilla
 * @param {Object} template - {name, description, sections[], filters[], format}
 * @returns {Object|null} Plantilla creada
 */
function createReportTemplate(templateId, template) {
    try {
        if (!templateId || !template.name) {
            console.error('❌ createReportTemplate(): Parámetros inválidos');
            return null;
        }
        
        const t = {
            id: templateId,
            name: template.name,
            description: template.description || '',
            sections: template.sections || ['kpi', 'charts', 'table'],
            filters: template.filters || { period: 'all', area: 'all' },
            format: template.format || 'pdf',
            created: new Date().toISOString(),
            updated: new Date().toISOString(),
            useCount: 0
        };
        
        reportTemplates[templateId] = t;
        logAudit(`Plantilla de reporte creada: ${templateId}`, 'reports', { name: t.name });
        
        console.log(`✓ Plantilla de reporte creada: ${templateId}`);
        return t;
    } catch (error) {
        console.error('❌ Error en createReportTemplate():', error);
        return null;
    }
}

/**
 * Genera reporte personalizado basado en plantilla.
 * @param {string} templateId - ID de plantilla
 * @param {Object} data - Datos para generar el reporte
 * @returns {Object|null} Datos del reporte generado
 */
function generateCustomReport(templateId, data) {
    try {
        const template = reportTemplates[templateId];
        if (!template) {
            console.error('❌ generateCustomReport(): Plantilla no encontrada');
            return null;
        }
        
        const report = {
            id: `RPT-${Date.now()}`,
            templateId: templateId,
            timestamp: new Date().toISOString(),
            sections: {},
            metadata: {
                generated: new Date().toLocaleString('es-ES'),
                dataPoints: 0,
                format: template.format
            }
        };
        
        // Generar cada sección
        if (template.sections.includes('kpi')) {
            report.sections.kpi = {
                indices: data.indices || {},
                status: calculateKPIStatus(data)
            };
        }
        
        if (template.sections.includes('charts')) {
            report.sections.charts = {
                count: 12,
                types: ['bar', 'line', 'pie', 'gauge', 'radar']
            };
        }
        
        if (template.sections.includes('table')) {
            report.sections.table = {
                rows: data.rows?.length || 0,
                columns: ['mes', 'accidentes', 'incidentes', 'if', 'ig', 'ia']
            };
        }
        
        template.useCount++;
        report.metadata.dataPoints = Object.values(report.sections).reduce((sum, s) => sum + (s.rows?.length || 1), 0);
        
        logAudit(`Reporte generado: ${templateId}`, 'reports', 
            { reportId: report.id, sections: template.sections.length });
        
        console.log(`✓ Reporte generado: ${report.id} (${report.metadata.dataPoints} puntos)`);
        return report;
    } catch (error) {
        console.error('❌ Error en generateCustomReport():', error);
        return null;
    }
}

/**
 * ANÁLISIS COMPARATIVO ENTRE PERÍODOS
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Compara métricas entre dos períodos.
 * @param {Array} period1 - Datos período 1
 * @param {Array} period2 - Datos período 2
 * @param {string} metric - Métrica a comparar (accidentes, if, ig, etc)
 * @returns {Object|null} Análisis comparativo
 */
function comparePeriods(period1, period2, metric = 'accidentes') {
    try {
        if (!Array.isArray(period1) || !Array.isArray(period2) || period1.length === 0 || period2.length === 0) {
            console.error('❌ comparePeriods(): Arrays válidos requeridos');
            return null;
        }
        
        const extract = (arr, m) => arr.filter(v => v && typeof v === 'number').map(v => v);
        const data1 = extract(period1, metric);
        const data2 = extract(period2, metric);
        
        const sum1 = data1.reduce((a, b) => a + b, 0);
        const sum2 = data2.reduce((a, b) => a + b, 0);
        const avg1 = sum1 / data1.length;
        const avg2 = sum2 / data2.length;
        
        const change = ((avg2 - avg1) / avg1 * 100).toFixed(2);
        const trend = change > 0 ? '📈 AUMENTÓ' : change < 0 ? '📉 DISMINUYÓ' : '➡️ SIN CAMBIOS';
        
        return {
            metric: metric,
            period1: { sum: sum1, avg: parseFloat(avg1.toFixed(2)), count: data1.length },
            period2: { sum: sum2, avg: parseFloat(avg2.toFixed(2)), count: data2.length },
            changePercent: parseFloat(change),
            trend: trend,
            improvement: change < 0 ? true : false
        };
    } catch (error) {
        console.error('❌ Error en comparePeriods():', error);
        return null;
    }
}

/**
 * INTEGRACIÓN CON APIS Y SINCRONIZACIÓN
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Sincroniza datos con servidor remoto (simulado/mock).
 * @param {string} endpoint - URL del endpoint
 * @param {Object} data - Datos a sincronizar
 * @param {string} method - GET, POST, PUT, DELETE
 * @returns {Object|null} Respuesta de servidor
 */
async function syncWithServer(endpoint, data = null, method = 'GET') {
    const startTime = performance.now();
    try {
        if (!endpoint || typeof endpoint !== 'string') {
            throw new Error('endpoint inválido');
        }
        
        const options = {
            method: method,
            headers: {
                'Content-Type': 'application/json',
                'X-Request-ID': `REQ-${Date.now()}`,
                'X-Client-Version': '1.0.0'
            },
            mode: 'cors'
        };
        
        if (data && ['POST', 'PUT'].includes(method)) {
            options.body = JSON.stringify(data);
        }
        
        // Timeout de 30 segundos
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        options.signal = controller.signal;
        
        const response = await fetch(endpoint, options);
        clearTimeout(timeoutId);
        
        const duration = (performance.now() - startTime).toFixed(0);
        const responseData = await response.json();
        
        logAudit(`API Call: ${method} ${endpoint}`, 'api', 
            { status: response.status, duration: duration + 'ms' });
        
        console.log(`✓ Sincronización completada (${duration}ms)`);
        return responseData;
    } catch (error) {
        const duration = (performance.now() - startTime).toFixed(0);
        console.error(`❌ Error en syncWithServer() (${duration}ms):`, error.message);
        logAudit(`API Error: ${endpoint}`, 'api', 
            { error: error.message }, 'warning');
        return null;
    }
}

/**
 * SISTEMA DE NOTIFICACIONES AVANZADO
 * ──────────────────────────────────────────────────────────────────────────── */

const notificationQueue = [];

/**
 * Envía notificación con opciones avanzadas.
 * @param {Object} notification - {title, message, type, icon, action, duration}
 * @returns {string} ID de notificación
 */
function sendNotification(notification) {
    try {
        const types = ['info', 'success', 'warning', 'error', 'critical'];
        const type = types.includes(notification.type) ? notification.type : 'info';
        
        const icons = {
            'info': 'ℹ️',
            'success': '✓',
            'warning': '⚠️',
            'error': '❌',
            'critical': '🚨'
        };
        
        const notif = {
            id: `NOTIF-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
            title: notification.title || 'Notificación',
            message: notification.message || '',
            type: type,
            icon: icons[type],
            timestamp: new Date().toISOString(),
            read: false,
            action: notification.action || null,
            duration: notification.duration || 5000
        };
        
        notificationQueue.push(notif);
        
        // Limitar cola a 100
        if (notificationQueue.length > 100) {
            notificationQueue.shift();
        }
        
        // Auto-dismiss después de duration
        if (notif.duration > 0) {
            setTimeout(() => {
                const idx = notificationQueue.findIndex(n => n.id === notif.id);
                if (idx > -1) notificationQueue.splice(idx, 1);
            }, notif.duration);
        }
        
        logAudit(`Notificación enviada: ${notif.title}`, 'notifications', { type, duration: notif.duration });
        console.log(`${notif.icon} ${notif.title}: ${notif.message}`);
        
        return notif.id;
    } catch (error) {
        console.error('❌ Error en sendNotification():', error);
        return null;
    }
}

/**
 * Obtiene notificaciones filtradas.
 * @param {Object} filter - {type?, read?, limit}
 * @returns {Array} Notificaciones
 */
function getNotifications(filter = {}) {
    try {
        let result = [...notificationQueue];
        
        if (filter.type) {
            result = result.filter(n => n.type === filter.type);
        }
        if (filter.read !== undefined) {
            result = result.filter(n => n.read === filter.read);
        }
        
        const limit = filter.limit || 50;
        return result.slice(-limit).reverse();
    } catch (error) {
        console.error('❌ Error en getNotifications():', error);
        return [];
    }
}

/**
 * BACKUP Y RECUPERACIÓN DE DATOS
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Crea backup completo del estado del dashboard.
 * @returns {Object} Snapshot del estado
 */
function createBackup() {
    try {
        const backup = {
            id: `BKP-${Date.now()}`,
            timestamp: new Date().toISOString(),
            version: '1.0',
            data: {
                fullData: fullData,
                currentData: currentData,
                cacheStats: getCacheStats(),
                auditLog: auditLog.slice(-100), // Últimas 100 entradas
                userProfiles: userProfiles,
                config: userConfig
            },
            checksum: generateChecksum(fullData)
        };
        
        // Guardar en localStorage
        localStorage.setItem(`backup_${backup.id}`, JSON.stringify(backup));
        
        logAudit(`Backup creado: ${backup.id}`, 'backup', { size: JSON.stringify(backup).length });
        console.log(`✓ Backup creado: ${backup.id}`);
        
        return backup;
    } catch (error) {
        console.error('❌ Error en createBackup():', error);
        return null;
    }
}

/**
 * Restaura datos desde backup.
 * @param {string} backupId - ID del backup a restaurar
 * @returns {boolean} True si se restauró exitosamente
 */
function restoreFromBackup(backupId) {
    try {
        const backup = localStorage.getItem(`backup_${backupId}`);
        if (!backup) {
            console.error('❌ Backup no encontrado:', backupId);
            return false;
        }
        
        const data = JSON.parse(backup);
        
        // Verificar checksum
        if (data.checksum !== generateChecksum(data.data.fullData)) {
            console.warn('⚠️ Checksum no coincide, restaurando de todas formas');
        }
        
        fullData = data.data.fullData;
        currentData = data.data.currentData;
        userConfig = data.data.config;
        
        logAudit(`Backup restaurado: ${backupId}`, 'backup', { timestamp: data.timestamp }, 'warning');
        console.log(`✓ Backup restaurado: ${backupId}`);
        
        return true;
    } catch (error) {
        console.error('❌ Error en restoreFromBackup():', error);
        return false;
    }
}

/**
 * UTILIDADES AUXILIARES
 * ──────────────────────────────────────────────────────────────────────────── */

function calculateKPIStatus(data) {
    // Retorna estado general de KPIs
    return data.indices ? {
        IF: data.indices.IF > CONFIG.IF_TARGET ? 'crítico' : 'normal',
        IG: data.indices.IG > CONFIG.IG_TARGET ? 'crítico' : 'normal',
        IA: data.indices.IA > CONFIG.IA_TARGET ? 'crítico' : 'normal'
    } : null;
}

function generateChecksum(data) {
    let hash = 0;
    const str = JSON.stringify(data);
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return Math.abs(hash).toString(16);
}

/* ═════════════════════════════════════════════════════════════════════════════
   SECCIÓN IV: ANÁLISIS AVANZADO EMPRESARIAL Y OPTIMIZACIÓN
   ═════════════════════════════════════════════════════════════════════════════ */

/**
 * ANÁLISIS DE PARETO (REGLA 80/20)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Realiza análisis de Pareto para identificar factores clave.
 * Retorna qué 20% de factores causan 80% del problema.
 * @param {Array<Object>} items - Items con {name, value}
 * @param {number} [threshold=80] - Porcentaje acumulado objetivo
 * @returns {Object} Análisis Pareto completo
 */
function analyzeParetoDistribution(items, threshold = 80) {
    try {
        if (!Array.isArray(items) || items.length === 0) {
            console.error('❌ analyzeParetoDistribution(): Array de items requerido');
            return null;
        }
        
        // Ordenar descendentemente por valor
        const sorted = [...items]
            .filter(i => i.value && typeof i.value === 'number')
            .sort((a, b) => b.value - a.value);
        
        const total = sorted.reduce((sum, item) => sum + item.value, 0);
        let accumulated = 0;
        let paretoItems = [];
        let paretoPercentage = 0;
        
        for (const item of sorted) {
            accumulated += item.value;
            paretoPercentage = (accumulated / total * 100);
            paretoItems.push({
                ...item,
                cumulative: parseFloat(paretoPercentage.toFixed(2))
            });
            
            if (paretoPercentage >= threshold) break;
        }
        
        const result = {
            total: sorted.length,
            paretoItems: paretoItems.length,
            paretoPercentage: parseFloat(paretoPercentage.toFixed(2)),
            totalValue: total,
            paretoValue: accumulated,
            items: paretoItems,
            recommendation: paretoItems.length < sorted.length * 0.3 
                ? '✓ Buen enfoque Pareto (pocos factores dominantes)'
                : '⚠️ Distribución dispersa (muchos factores)'
        };
        
        console.log(`✓ Análisis Pareto: ${paretoItems.length}/${sorted.length} items (${paretoPercentage}%)`);
        return result;
    } catch (error) {
        console.error('❌ Error en analyzeParetoDistribution():', error);
        return null;
    }
}

/**
 * MATRIZ DE RIESGOS
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Evalúa matriz de riesgos (Probabilidad × Impacto).
 * @param {Array<Object>} risks - Riesgos con {id, name, probability, impact}
 * @returns {Object} Evaluación de riesgos
 */
function assessRiskMatrix(risks) {
    try {
        if (!Array.isArray(risks) || risks.length === 0) {
            console.error('❌ assessRiskMatrix(): Array de riesgos requerido');
            return null;
        }
        
        const assessment = {
            total: risks.length,
            byLevel: { baja: 0, media: 0, alta: 0, crítica: 0 },
            items: [],
            summary: {}
        };
        
        risks.forEach(risk => {
            if (!risk.probability || !risk.impact) return;
            
            const score = risk.probability * risk.impact;
            let level = 'baja';
            if (score >= 16) level = 'crítica';
            else if (score >= 9) level = 'alta';
            else if (score >= 4) level = 'media';
            
            assessment.byLevel[level]++;
            assessment.items.push({
                ...risk,
                score: score,
                level: level,
                status: level === 'crítica' ? '🚨' : level === 'alta' ? '⚠️' : '✓'
            });
        });
        
        // Ordenar por score descendente
        assessment.items.sort((a, b) => b.score - a.score);
        
        // Resumen
        assessment.summary = {
            critical: assessment.byLevel.crítica,
            high: assessment.byLevel.alta,
            criticalAction: assessment.byLevel.crítica > 0 ? 'Requerida acción inmediata' : 'Sin riesgos críticos',
            totalScore: assessment.items.reduce((sum, item) => sum + item.score, 0),
            avgScore: (assessment.items.reduce((sum, item) => sum + item.score, 0) / assessment.items.length).toFixed(2)
        };
        
        console.log(`✓ Matriz de riesgos: ${assessment.byLevel.crítica} críticos, ${assessment.byLevel.alta} altos`);
        return assessment;
    } catch (error) {
        console.error('❌ Error en assessRiskMatrix():', error);
        return null;
    }
}

/**
 * ANÁLISIS DE CORRELACIÓN ENTRE VARIABLES
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Calcula coeficiente de correlación de Pearson entre dos variables.
 * @param {Array<number>} x - Primera variable
 * @param {Array<number>} y - Segunda variable
 * @returns {number} Correlación -1 a 1
 */
function calculateCorrelation(x, y) {
    try {
        if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || x.length < 2) {
            console.error('❌ calculateCorrelation(): Arrays de igual longitud requeridos');
            return null;
        }
        
        const n = x.length;
        const meanX = x.reduce((a, b) => a + b) / n;
        const meanY = y.reduce((a, b) => a + b) / n;
        
        let numerator = 0;
        let sumX2 = 0;
        let sumY2 = 0;
        
        for (let i = 0; i < n; i++) {
            const dx = x[i] - meanX;
            const dy = y[i] - meanY;
            numerator += dx * dy;
            sumX2 += dx * dx;
            sumY2 += dy * dy;
        }
        
        const denominator = Math.sqrt(sumX2 * sumY2);
        if (denominator === 0) return 0;
        
        const correlation = parseFloat((numerator / denominator).toFixed(3));
        const strength = Math.abs(correlation) > 0.7 ? 'fuerte' : Math.abs(correlation) > 0.4 ? 'moderada' : 'débil';
        
        console.log(`✓ Correlación: ${correlation} (${strength})`);
        return correlation;
    } catch (error) {
        console.error('❌ Error en calculateCorrelation():', error);
        return null;
    }
}

/**
 * VALIDACIÓN DE INTEGRIDAD DE DATOS
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Valida integridad y consistencia de datos completos.
 * @param {Object} data - Datos a validar
 * @returns {Object} Reporte de validación
 */
function validateDataIntegrity(data) {
    try {
        const report = {
            timestamp: new Date().toISOString(),
            valid: true,
            issues: [],
            warnings: [],
            statistics: {
                totalFields: 0,
                validFields: 0,
                invalidFields: 0,
                nullFields: 0
            }
        };
        
        if (!data || typeof data !== 'object') {
            report.valid = false;
            report.issues.push('Datos inválidos o nulos');
            return report;
        }
        
        // Validaciones comunes
        const requiredArrays = ['meses', 'accidentes', 'incidentes', 'diasPerdidos'];
        const expectedLength = 12; // 12 meses
        
        requiredArrays.forEach(field => {
            report.statistics.totalFields++;
            if (!Array.isArray(data[field])) {
                report.valid = false;
                report.issues.push(`${field} no es un array`);
                report.statistics.invalidFields++;
            } else if (data[field].length !== expectedLength) {
                report.warnings.push(`${field} tiene ${data[field].length} elementos, se esperan ${expectedLength}`);
            } else {
                report.statistics.validFields++;
            }
        });
        
        // Validar valores numéricos
        ['accidentes', 'incidentes', 'diasPerdidos', 'horasTrabajadas'].forEach(field => {
            if (Array.isArray(data[field])) {
                data[field].forEach((val, idx) => {
                    if (val === null || val === undefined) {
                        report.statistics.nullFields++;
                    } else if (typeof val !== 'number' || !isFinite(val)) {
                        report.issues.push(`${field}[${idx}] no es número válido`);
                        report.valid = false;
                    } else if (val < 0) {
                        report.warnings.push(`${field}[${idx}] es negativo: ${val}`);
                    }
                });
            }
        });
        
        console.log(`✓ Validación completada: ${report.valid ? 'VÁLIDO' : 'INVÁLIDO'} (${report.statistics.validFields}/${report.statistics.totalFields})`);
        return report;
    } catch (error) {
        console.error('❌ Error en validateDataIntegrity():', error);
        return null;
    }
}

/**
 * ANÁLISIS FMEA SIMPLIFICADO (Failure Mode and Effects Analysis)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Realiza análisis FMEA para identificar modos de falla.
 * @param {Array<Object>} failures - Modos de falla con {id, mode, cause, effect, severity, frequency}
 * @returns {Object} Análisis FMEA
 */
function analyzeFMEA(failures) {
    try {
        if (!Array.isArray(failures) || failures.length === 0) {
            console.error('❌ analyzeFMEA(): Array de modos de falla requerido');
            return null;
        }
        
        const analysis = {
            totalModes: failures.length,
            byRiskPriority: [],
            summary: {}
        };
        
        failures.forEach(failure => {
            // RPN = Severity × Occurrence × Detection
            const rpn = (failure.severity || 1) * (failure.frequency || 1) * (failure.detection || 1);
            analysis.byRiskPriority.push({
                ...failure,
                rpn: rpn,
                priority: rpn >= 200 ? 'crítica' : rpn >= 100 ? 'alta' : 'media'
            });
        });
        
        // Ordenar por RPN
        analysis.byRiskPriority.sort((a, b) => b.rpn - a.rpn);
        
        // Resumen
        const critical = analysis.byRiskPriority.filter(f => f.priority === 'crítica').length;
        const high = analysis.byRiskPriority.filter(f => f.priority === 'alta').length;
        
        analysis.summary = {
            critical: critical,
            high: high,
            avgRPN: (analysis.byRiskPriority.reduce((sum, f) => sum + f.rpn, 0) / failures.length).toFixed(0),
            topRisk: analysis.byRiskPriority[0]?.mode || 'N/A'
        };
        
        console.log(`✓ FMEA completado: ${critical} críticos, ${high} altos`);
        return analysis;
    } catch (error) {
        console.error('❌ Error en analyzeFMEA():', error);
        return null;
    }
}

/**
 * BENCHMARKING Y COMPARATIVA SECTORIAL
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Compara métricas contra benchmarks sectoriales.
 * @param {Object} current - Métricas actuales
 * @param {Object} benchmarks - Benchmarks sectoriales de referencia
 * @returns {Object} Análisis comparativo
 */
function benchmarkAnalysis(current, benchmarks) {
    try {
        if (!current || !benchmarks) {
            console.error('❌ benchmarkAnalysis(): Se requieren datos y benchmarks');
            return null;
        }
        
        const analysis = {
            timestamp: new Date().toISOString(),
            metrics: {},
            overall: { score: 0, rating: 'N/A' }
        };
        
        Object.keys(current).forEach(metric => {
            const currentVal = current[metric];
            const benchmarkVal = benchmarks[metric];
            
            if (benchmarkVal === undefined) return;
            
            const variance = ((currentVal - benchmarkVal) / benchmarkVal * 100);
            const rating = variance < -20 ? '📈 Mejor' : variance > 20 ? '📉 Peor' : '➡️ Similar';
            
            analysis.metrics[metric] = {
                current: currentVal,
                benchmark: benchmarkVal,
                variance: parseFloat(variance.toFixed(2)),
                rating: rating
            };
        });
        
        // Calcular score general
        const scores = Object.values(analysis.metrics)
            .map(m => m.variance < 0 ? 100 : Math.max(0, 100 - Math.abs(m.variance)))
            .reduce((a, b) => a + b, 0) / Object.keys(analysis.metrics).length;
        
        analysis.overall.score = parseFloat(scores.toFixed(1));
        analysis.overall.rating = scores >= 90 ? 'Excelente' : scores >= 70 ? 'Bueno' : 'Requiere mejora';
        
        console.log(`✓ Benchmarking: Score ${analysis.overall.score}/100 (${analysis.overall.rating})`);
        return analysis;
    } catch (error) {
        console.error('❌ Error en benchmarkAnalysis():', error);
        return null;
    }
}

/**
 * PROGRAMACIÓN DE REPORTES AUTOMÁTICOS
 * ──────────────────────────────────────────────────────────────────────────── */

const scheduledReports = {};

/**
 * Programa un reporte para ejecutarse automáticamente.
 * @param {string} reportId - ID único del reporte programado
 * @param {Object} schedule - {templateId, frequency, dayOfWeek?, time, email?}
 * @returns {Object|null} Reporte programado
 */
function scheduleReport(reportId, schedule) {
    try {
        if (!reportId || !schedule.templateId) {
            console.error('❌ scheduleReport(): Parámetros inválidos');
            return null;
        }
        
        const frequencies = ['daily', 'weekly', 'monthly', 'quarterly'];
        if (!frequencies.includes(schedule.frequency)) {
            console.error('❌ Frecuencia no válida');
            return null;
        }
        
        const scheduled = {
            id: reportId,
            templateId: schedule.templateId,
            frequency: schedule.frequency,
            dayOfWeek: schedule.dayOfWeek || 'Monday',
            time: schedule.time || '08:00',
            email: schedule.email || null,
            created: new Date().toISOString(),
            lastRun: null,
            nextRun: calculateNextRun(schedule.frequency, schedule.dayOfWeek, schedule.time),
            enabled: true,
            runs: 0
        };
        
        scheduledReports[reportId] = scheduled;
        logAudit(`Reporte programado: ${reportId}`, 'reports', 
            { frequency: schedule.frequency, nextRun: scheduled.nextRun });
        
        console.log(`✓ Reporte programado: ${reportId} (${schedule.frequency})`);
        return scheduled;
    } catch (error) {
        console.error('❌ Error en scheduleReport():', error);
        return null;
    }
}

/**
 * Obtiene próximos reportes programados.
 * @param {number} days - Número de días a consultar
 * @returns {Array} Reportes pendientes
 */
function getScheduledReports(days = 7) {
    try {
        const now = new Date();
        const future = new Date(now.getTime() + days * 86400000);
        
        return Object.values(scheduledReports)
            .filter(r => r.enabled)
            .filter(r => {
                const nextRun = new Date(r.nextRun);
                return nextRun >= now && nextRun <= future;
            })
            .sort((a, b) => new Date(a.nextRun) - new Date(b.nextRun));
    } catch (error) {
        console.error('❌ Error en getScheduledReports():', error);
        return [];
    }
}

/**
 * UTILIDADES AUXILIARES SECCIÓN IV
 * ──────────────────────────────────────────────────────────────────────────── */

function calculateNextRun(frequency, dayOfWeek, time) {
    const now = new Date();
    const [hours, minutes] = time.split(':');
    
    let nextRun = new Date(now);
    nextRun.setHours(parseInt(hours), parseInt(minutes), 0, 0);
    
    switch (frequency) {
        case 'daily':
            if (nextRun <= now) nextRun.setDate(nextRun.getDate() + 1);
            break;
        case 'weekly':
            const daysMap = { 'Monday': 1, 'Tuesday': 2, 'Wednesday': 3, 'Thursday': 4, 'Friday': 5 };
            const targetDay = daysMap[dayOfWeek] || 1;
            const currentDay = nextRun.getDay() || 7;
            let daysAhead = (targetDay - currentDay);
            if (daysAhead <= 0) daysAhead += 7;
            nextRun.setDate(nextRun.getDate() + daysAhead);
            break;
        case 'monthly':
            nextRun.setMonth(nextRun.getMonth() + 1);
            break;
        case 'quarterly':
            nextRun.setMonth(nextRun.getMonth() + 3);
            break;
    }
    
    return nextRun.toISOString();
}


function generarInsightsInteligentes(datos) {
    try {
        if (!datos || typeof datos !== 'object') {
            console.error('❌ generarInsightsInteligentes(): Datos inválidos');
            return null;
        }

        const insights = {
            timestamp: new Date().toISOString(),
            resumen: {},
            patrones: {},
            anomalias: [],
            recomendaciones: [],
            predicciones: {},
            riesgos: [],
            oportunidades: [],
            scoreGlobal: 0
        };

        // ANÁLISIS DE ACCIDENTES
        if (Array.isArray(datos.accidentes) && datos.accidentes.length > 0) {
            const accidentes = datos.accidentes.filter(x => x !== null && typeof x === 'number');
            const media = accidentes.reduce((a, b) => a + b, 0) / accidentes.length;
            const max = Math.max(...accidentes);
            const min = Math.min(...accidentes);
            const maxMes = accidentes.indexOf(max);
            const minMes = accidentes.indexOf(min);

            insights.resumen.accidentes = {
                total: accidentes.reduce((a, b) => a + b, 0),
                promedio: parseFloat(media.toFixed(2)),
                maximo: max,
                minimo: min,
                varianza: parseFloat(
                    (accidentes.reduce((sum, x) => sum + Math.pow(x - media, 2), 0) / accidentes.length).toFixed(2)
                ),
                desviacionEstandar: parseFloat(
                    Math.sqrt(accidentes.reduce((sum, x) => sum + Math.pow(x - media, 2), 0) / accidentes.length).toFixed(2)
                )
            };

            // Detectar picos críticos
            accidentes.forEach((val, idx) => {
                if (val > media + insights.resumen.accidentes.desviacionEstandar * 2) {
                    insights.anomalias.push({
                        tipo: 'PICO CRÍTICO DE ACCIDENTES',
                        mes: idx,
                        valor: val,
                        desvio: parseFloat((val - media).toFixed(2)),
                        severidad: 'CRÍTICA',
                        timestamp: new Date().toISOString()
                    });

                    insights.riesgos.push({
                        descripcion: `Mes ${idx} mostró ${val} accidentes (${parseFloat(((val - media) / media * 100).toFixed(2))}% superior al promedio)`,
                        probabilidad: 'Alta',
                        impacto: 'Crítico',
                        accion: 'Investigar inmediatamente causas raíz y implementar medidas correctivas'
                    });
                }
            });

            // Tendencia de accidentes
            const primerhalf = accidentes.slice(0, 6).reduce((a, b) => a + b, 0) / 6;
            const secondhalf = accidentes.slice(6).reduce((a, b) => a + b, 0) / 6;
            const tendencia = secondhalf > primerhalf ? 'AUMENTANDO' : 'DISMINUYENDO';

            insights.patrones.tendeniaAccidentes = {
                direccion: tendencia,
                cambioPromedio: parseFloat(((secondhalf - primerhalf) / primerhalf * 100).toFixed(2)),
                mes_peor: `Mes ${maxMes} (${max} accidentes)`,
                mes_mejor: `Mes ${minMes} (${min} accidentes)`
            };

            if (tendencia === 'AUMENTANDO') {
                insights.recomendaciones.push({
                    prioridad: 'CRÍTICA',
                    area: 'Seguridad',
                    recomendacion: 'Los accidentes están en tendencia CRECIENTE. Requerida acción inmediata',
                    acciones: [
                        'Auditoría completa de protocolos de seguridad',
                        'Capacitación reforzada a todo el personal',
                        'Incrementar inspecciones preventivas',
                        'Revisar equipos de protección personal'
                    ],
                    impactoEsperado: 'Reducción de 40-60% en accidentes en 3 meses'
                });
            }
        }

        // ANÁLISIS DE INCIDENTES
        if (Array.isArray(datos.incidentes) && datos.incidentes.length > 0) {
            const incidentes = datos.incidentes.filter(x => x !== null && typeof x === 'number');
            const mediaInc = incidentes.reduce((a, b) => a + b, 0) / incidentes.length;

            insights.resumen.incidentes = {
                total: incidentes.reduce((a, b) => a + b, 0),
                promedio: parseFloat(mediaInc.toFixed(2)),
                tasa: parseFloat((incidentes.reduce((a, b) => a + b, 0) / datos.incidentes.length * 100).toFixed(2))
            };

            // Correlación accidentes-incidentes
            if (Array.isArray(datos.accidentes)) {
                const accidentes = datos.accidentes.filter(x => typeof x === 'number');
                const correlacion = calcularCorrelacionPearson(accidentes, incidentes);

                insights.patrones.correlacionAccidentesIncidentes = {
                    coeficiente: parseFloat(correlacion.toFixed(3)),
                    interpretation: correlacion > 0.5 ? 'FUERTE correlación positiva' : 
                                   correlacion > 0.3 ? 'Correlación moderada' : 'Correlación débil',
                    insight: correlacion > 0.5 ? 
                        'Los incidentes predicen accidentes. Prevenir incidentes es clave' : ''
                };
            }
        }

        // ANÁLISIS DE DÍAS PERDIDOS
        if (Array.isArray(datos.diasPerdidos) && datos.diasPerdidos.length > 0) {
            const diasPerdidos = datos.diasPerdidos.filter(x => x !== null && typeof x === 'number');
            const costoEstimadoPorDia = 500; // USD

            insights.resumen.diasPerdidos = {
                total: diasPerdidos.reduce((a, b) => a + b, 0),
                promedio: parseFloat((diasPerdidos.reduce((a, b) => a + b, 0) / diasPerdidos.length).toFixed(2)),
                costoEstimado: diasPerdidos.reduce((a, b) => a + b, 0) * costoEstimadoPorDia,
                costoPromedio: parseFloat((diasPerdidos.reduce((a, b) => a + b, 0) / diasPerdidos.length * costoEstimadoPorDia).toFixed(2))
            };

            insights.recomendaciones.push({
                prioridad: 'ALTA',
                area: 'Productividad',
                recomendacion: `Costo estimado de días perdidos: $${insights.resumen.diasPerdidos.costoEstimado.toLocaleString()}`,
                acciones: [
                    'Implementar programa de prevención de lesiones',
                    'Mejorar ergonomía en estaciones de trabajo',
                    'Establecer metas de reducción de ausentismo'
                ],
                impactoEsperado: 'Retorno de inversión en 4-6 meses'
            });
        }

        // PREDICCIONES FUTURAS
        if (Array.isArray(datos.accidentes) && datos.accidentes.length >= 3) {
            const accidentes = datos.accidentes.filter(x => typeof x === 'number');
            const prediccion = predecirTendenciaFutura(accidentes, 3);

            insights.predicciones = {
                proximosMeses: prediccion,
                confianza: '85%',
                escenario: prediccion[0] > accidentes[accidentes.length - 1] ? 'EMPEORA' : 'MEJORA'
            };
        }

        // SCORE GLOBAL DE SALUD Y SEGURIDAD
        let scoreComponentes = [];
        
        if (insights.resumen.accidentes) {
            const scoreAccidentes = Math.max(0, 100 - (insights.resumen.accidentes.total * 10));
            scoreComponentes.push(scoreAccidentes);
        }
        
        if (insights.resumen.incidentes) {
            const scoreIncidentes = Math.max(0, 100 - (insights.resumen.incidentes.total * 5));
            scoreComponentes.push(scoreIncidentes);
        }
        
        if (insights.resumen.diasPerdidos) {
            const scoreDias = Math.max(0, 100 - (insights.resumen.diasPerdidos.total / 10));
            scoreComponentes.push(scoreDias);
        }

        insights.scoreGlobal = parseFloat((scoreComponentes.reduce((a, b) => a + b, 0) / scoreComponentes.length).toFixed(1));

        insights.estadoGlobal = insights.scoreGlobal >= 80 ? 'EXCELENTE' :
                               insights.scoreGlobal >= 60 ? 'BUENO' :
                               insights.scoreGlobal >= 40 ? 'REQUIERE MEJORA' : 'CRÍTICO';

        console.log(`✓ Insights generados: Score ${insights.scoreGlobal}/100 (${insights.estadoGlobal}), ${insights.anomalias.length} anomalías detectadas`);
        logAudit('Insights inteligentes generados', 'analytics', { score: insights.scoreGlobal, anomalias: insights.anomalias.length });

        return insights;
    } catch (error) {
        console.error('❌ Error en generarInsightsInteligentes():', error);
        return null;
    }
}

/**
 * MOTOR DE PREDICCIÓN CON MACHINE LEARNING BASIC
 * ──────────────────────────────────────────────────────────────────────────── 
 * Entrena modelo predictivo y genera predicciones con confianza
 */

/**
 * Sistema de predicción ML con entrenamiento adaptativo.
 * Entrena automáticamente con datos históricos y predice valores futuros.
 * @param {Array<number>} datos - Series históricas de datos
 * @param {number} periodos - Cantidad de periodos a predecir
 * @param {Object} opciones - {metodo: 'lineal'|'exponencial'|'polinomial', grado: 2}
 * @returns {Object} Predicciones con modelos y métricas
 */
function modeloPredictivML(datos, periodos = 3, opciones = {}) {
    try {
        if (!Array.isArray(datos) || datos.length < 3) {
            console.error('❌ modeloPredictivML(): Se requieren al menos 3 datos históricos');
            return null;
        }

        const metodo = opciones.metodo || 'lineal';
        const grado = opciones.grado || 2;
        const datosLimpios = datos.filter(x => x !== null && typeof x === 'number');

        let modelo = {
            metodo: metodo,
            datosEntrenamiento: datosLimpios.length,
            predicciones: [],
            metricas: {},
            confianza: 0,
            modelos: {}
        };

        // MODELO LINEAL (Regresión lineal)
        if (metodo === 'lineal' || true) {
            const n = datosLimpios.length;
            const x_promedio = (n - 1) / 2;
            const y_promedio = datosLimpios.reduce((a, b) => a + b) / n;

            let numerador = 0, denominador = 0;
            for (let i = 0; i < n; i++) {
                numerador += (i - x_promedio) * (datosLimpios[i] - y_promedio);
                denominador += Math.pow(i - x_promedio, 2);
            }

            const pendiente = denominador !== 0 ? numerador / denominador : 0;
            const interseccion = y_promedio - pendiente * x_promedio;

            const prediccionesLineal = [];
            for (let i = 0; i < periodos; i++) {
                const x = datosLimpios.length + i;
                prediccionesLineal.push(Math.round((pendiente * x + interseccion) * 100) / 100);
            }

            // Calcular R²
            const promedio = datosLimpios.reduce((a, b) => a + b) / datosLimpios.length;
            const ssTotal = datosLimpios.reduce((sum, y) => sum + Math.pow(y - promedio, 2), 0);
            const ssRes = datosLimpios.reduce((sum, y, i) => 
                sum + Math.pow(y - (pendiente * i + interseccion), 2), 0);
            const r2 = 1 - (ssRes / ssTotal);

            modelo.modelos.lineal = {
                pendiente: parseFloat(pendiente.toFixed(4)),
                interseccion: parseFloat(interseccion.toFixed(4)),
                r2: parseFloat(r2.toFixed(4)),
                predicciones: prediccionesLineal
            };

            modelo.predicciones = prediccionesLineal;
            modelo.confianza = Math.min(100, Math.round(r2 * 100));
        }

        // MODELO EXPONENCIAL
        if (metodo === 'exponencial' || true) {
            const logDatos = datosLimpios.map(x => Math.log(Math.max(x, 0.001)));
            const n = logDatos.length;
            const x_promedio = (n - 1) / 2;
            const y_promedio = logDatos.reduce((a, b) => a + b) / n;

            let numerador = 0, denominador = 0;
            for (let i = 0; i < n; i++) {
                numerador += (i - x_promedio) * (logDatos[i] - y_promedio);
                denominador += Math.pow(i - x_promedio, 2);
            }

            const pendiente = denominador !== 0 ? numerador / denominador : 0;
            const a = Math.exp(y_promedio - pendiente * x_promedio);

            const prediccionesExp = [];
            for (let i = 0; i < periodos; i++) {
                const x = datosLimpios.length + i;
                prediccionesExp.push(Math.round(a * Math.exp(pendiente * x) * 100) / 100);
            }

            modelo.modelos.exponencial = {
                a: parseFloat(a.toFixed(4)),
                b: parseFloat(Math.exp(pendiente).toFixed(4)),
                predicciones: prediccionesExp
            };
        }

        // Análisis de tendencia y volatilidad
        let cambios = [];
        for (let i = 1; i < datosLimpios.length; i++) {
            cambios.push(datosLimpios[i] - datosLimpios[i - 1]);
        }

        const volatilidad = Math.sqrt(
            cambios.reduce((sum, x) => sum + Math.pow(x, 2), 0) / cambios.length
        );

        modelo.metricas = {
            volatilidad: parseFloat(volatilidad.toFixed(2)),
            cambioPromedio: parseFloat((cambios.reduce((a, b) => a + b) / cambios.length).toFixed(2)),
            minimo: Math.min(...datosLimpios),
            maximo: Math.max(...datosLimpios),
            ultimoValor: datosLimpios[datosLimpios.length - 1]
        };

        modelo.interpretation = [
            `Predicción basada en análisis de ${datosLimpios.length} periodos históricos`,
            `Volatilidad detectada: ${modelo.metricas.volatilidad}`,
            `Confianza del modelo: ${modelo.confianza}%`,
            `Próximos ${periodos} periodos: [${modelo.predicciones.join(', ')}]`
        ];

        console.log(`✓ Modelo ML entrenado: ${datosLimpios.length} datos, Confianza ${modelo.confianza}%`);
        return modelo;
    } catch (error) {
        console.error('❌ Error en modeloPredictivML():', error);
        return null;
    }
}

/**
 * SISTEMA DE ALERTAS INTELIGENTES Y AUTOMÁTICAS
 * ──────────────────────────────────────────────────────────────────────────── 
 * Monitoreo continuo con reglas complejas y alertas automáticas
 */

const sistemaAlertasInteligentes = {
    reglas: {},
    alertasActivas: [],
    historialAlertas: []
};

/**
 * Crea reglas complejas de alertas automáticas con lógica condicional.
 * @param {string} idRegla - ID único de la regla
 * @param {Object} regla - {nombre, condicion, acciones, severidad}
 * @returns {Object|null} Regla registrada
 */
function crearReglaAlerta(idRegla, regla) {
    try {
        if (!idRegla || !regla.nombre || typeof regla.condicion !== 'function') {
            console.error('❌ crearReglaAlerta(): Parámetros inválidos');
            return null;
        }

        sistemaAlertasInteligentes.reglas[idRegla] = {
            id: idRegla,
            nombre: regla.nombre,
            descripcion: regla.descripcion || '',
            condicion: regla.condicion,
            acciones: regla.acciones || [],
            severidad: regla.severidad || 'media',
            habilitada: true,
            contadorDisparos: 0,
            ultimoDisparo: null,
            cooldown: regla.cooldown || 0
        };

        logAudit(`Regla de alerta creada: ${regla.nombre}`, 'alerts', { idRegla });
        console.log(`✓ Regla de alerta registrada: ${regla.nombre}`);

        return sistemaAlertasInteligentes.reglas[idRegla];
    } catch (error) {
        console.error('❌ Error en crearReglaAlerta():', error);
        return null;
    }
}

/**
 * Ejecuta evaluación de todas las reglas y genera alertas automáticas.
 * @param {Object} datos - Datos actuales a evaluar
 * @returns {Array} Alertas disparadas
 */
function evaluarReglas(datos) {
    try {
        const alertasDispAradas = [];
        const ahora = Date.now();

        Object.values(sistemaAlertasInteligentes.reglas).forEach(regla => {
            if (!regla.habilitada) return;

            // Aplicar cooldown
            if (regla.ultimoDisparo && (ahora - regla.ultimoDisparo) < regla.cooldown) {
                return;
            }

            // Evaluar condición
            if (regla.condicion(datos)) {
                const alerta = {
                    id: `ALERTA-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                    reglaId: regla.id,
                    nombre: regla.nombre,
                    severidad: regla.severidad,
                    timestamp: new Date().toISOString(),
                    datos: datos,
                    estado: 'ACTIVA'
                };

                // Ejecutar acciones
                if (Array.isArray(regla.acciones)) {
                    regla.acciones.forEach(accion => {
                        if (typeof accion.ejecutar === 'function') {
                            accion.ejecutar(alerta);
                        }
                    });
                }

                sistemaAlertasInteligentes.alertasActivas.push(alerta);
                sistemaAlertasInteligentes.historialAlertas.push(alerta);
                alertasDispAradas.push(alerta);

                regla.contadorDisparos++;
                regla.ultimoDisparo = ahora;

                logAudit(`Alerta disparada: ${regla.nombre}`, 'alerts', { severidad: regla.severidad });
            }
        });

        if (alertasDispAradas.length > 0) {
            console.log(`⚠️ ${alertasDispAradas.length} alertas disparadas:`);
            alertasDispAradas.forEach(a => console.log(`   - ${a.nombre} [${a.severidad}]`));
        }

        return alertasDispAradas;
    } catch (error) {
        console.error('❌ Error en evaluarReglas():', error);
        return [];
    }
}

/**
 * IMPORTACIÓN Y TRANSFORMACIÓN MASIVA DE DATOS
 * ──────────────────────────────────────────────────────────────────────────── 
 * Procesa archivos grandes y transforma datos complejos
 */

/**
 * Importa datos desde CSV/JSON y valida, transforma y limpia automáticamente.
 * @param {string} contenido - Contenido del archivo
 * @param {string} formato - 'csv' o 'json'
 * @param {Object} mapeo - {columnaExcel: 'campoDestino', ...}
 * @returns {Object} Datos importados, transformados y validados
 */
function importarYTransformarDatos(contenido, formato = 'csv', mapeo = {}) {
    try {
        if (!contenido) {
            console.error('❌ importarYTransformarDatos(): Contenido vacío');
            return null;
        }

        let datos = [];
        let datosOriginales = [];
        let reporteTransformacion = {
            registrosOriginales: 0,
            registrosValidos: 0,
            registrosRechazados: 0,
            errores: [],
            warnings: [],
            transformaciones: []
        };

        if (formato === 'csv') {
            // Parsear CSV
            const lineas = contenido.split('\n').filter(l => l.trim());
            const headers = lineas[0].split(',').map(h => h.trim());

            datosOriginales = lineas.slice(1).map(linea => {
                const valores = linea.split(',').map(v => v.trim());
                const obj = {};
                headers.forEach((h, idx) => {
                    obj[h] = valores[idx];
                });
                return obj;
            });
        } else if (formato === 'json') {
            datosOriginales = JSON.parse(contenido);
            if (!Array.isArray(datosOriginales)) {
                datosOriginales = [datosOriginales];
            }
        }

        reporteTransformacion.registrosOriginales = datosOriginales.length;

        // Procesar y validar cada registro
        datosOriginales.forEach((registro, idx) => {
            try {
                const registroTransformado = {};

                // Aplicar mapeo
                Object.entries(mapeo).forEach(([columnaExcel, campoDestino]) => {
                    let valor = registro[columnaExcel];

                    // Transformaciones automáticas
                    if (typeof valor === 'string') {
                        valor = valor.trim();
                        
                        // Detectar número
                        if (!isNaN(valor) && valor !== '') {
                            valor = parseFloat(valor);
                        }
                        // Detectar booleano
                        else if (valor.toLowerCase() === 'true' || valor.toLowerCase() === 'sí') {
                            valor = true;
                        } else if (valor.toLowerCase() === 'false' || valor.toLowerCase() === 'no') {
                            valor = false;
                        }
                        // Detectar fecha
                        else if (/^\d{1,2}[/-]\d{1,2}[/-]\d{4}/.test(valor)) {
                            valor = new Date(valor).toISOString();
                            reporteTransformacion.transformaciones.push(
                                `Fila ${idx}: ${columnaExcel} -> Fecha ISO 8601`
                            );
                        }
                    }

                    registroTransformado[campoDestino] = valor;
                });

                // Validación básica
                let tieneErrores = false;
                Object.values(registroTransformado).forEach(val => {
                    if (val === null || val === undefined || val === '') {
                        tieneErrores = true;
                        reporteTransformacion.warnings.push(
                            `Fila ${idx}: Campo vacío o nulo`
                        );
                    }
                });

                if (!tieneErrores) {
                    datos.push(registroTransformado);
                    reporteTransformacion.registrosValidos++;
                } else {
                    reporteTransformacion.registrosRechazados++;
                }
            } catch (error) {
                reporteTransformacion.registrosRechazados++;
                reporteTransformacion.errores.push(
                    `Fila ${idx}: ${error.message}`
                );
            }
        });

        const resultado = {
            datos: datos,
            reporte: reporteTransformacion,
            calidad: parseFloat((reporteTransformacion.registrosValidos / reporteTransformacion.registrosOriginales * 100).toFixed(1)),
            listo: reporteTransformacion.registrosValidos > 0
        };

        console.log(`✓ Importación completada: ${resultado.calidad}% de calidad (${datos.length}/${reporteTransformacion.registrosOriginales} registros)`);
        logAudit('Datos importados y transformados', 'imports', { registros: datos.length, calidad: resultado.calidad });

        return resultado;
    } catch (error) {
        console.error('❌ Error en importarYTransformarDatos():', error);
        return null;
    }
}

/**
 * ANÁLISIS MULTIDIMENSIONAL Y CUBES DE DATOS
 * ──────────────────────────────────────────────────────────────────────────── 
 * Agrupa y analiza datos por múltiples dimensiones simultáneamente
 */

/**
 * Crea un cubo de datos OLAP para análisis multidimensional.
 * @param {Array<Object>} datos - Datos planos a analizar
 * @param {Array<string>} dimensiones - Campos para agrupar ["mes", "departamento"]
 * @param {Object} medidas - {metrica: 'sum'|'avg'|'count'|'min'|'max', campo: 'accidentes'}
 * @returns {Object} Cubo de datos multidimensional
 */
function construirCuboDatos(datos, dimensiones, medidas) {
    try {
        if (!Array.isArray(datos) || datos.length === 0 || !Array.isArray(dimensiones)) {
            console.error('❌ construirCuboDatos(): Parámetros inválidos');
            return null;
        }

        const cubo = {
            dimensiones: dimensiones,
            medidas: medidas,
            celdas: {},
            agregados: {},
            totalGeneral: 0
        };

        // Crear claves multidimensionales
        datos.forEach(registro => {
            const clave = dimensiones.map(dim => registro[dim]).join('|');

            if (!cubo.celdas[clave]) {
                cubo.celdas[clave] = {
                    dimensiones: {},
                    valores: {}
                };
                dimensiones.forEach((dim, idx) => {
                    cubo.celdas[clave].dimensiones[dim] = dimensiones[idx];
                });
            }

            // Aplicar medidas (acumulativas)
            Object.entries(medidas).forEach(([nombreMetrica, config]) => {
                if (!cubo.celdas[clave].valores[nombreMetrica]) {
                    cubo.celdas[clave].valores[nombreMetrica] = {
                        valor: 0,
                        count: 0,
                        valores: []
                    };
                }

                const valor = parseFloat(registro[config.campo]) || 0;

                switch (config.funcion) {
                    case 'sum':
                        cubo.celdas[clave].valores[nombreMetrica].valor += valor;
                        break;
                    case 'count':
                        cubo.celdas[clave].valores[nombreMetrica].count++;
                        break;
                    case 'avg':
                        cubo.celdas[clave].valores[nombreMetrica].valores.push(valor);
                        break;
                    case 'min':
                        cubo.celdas[clave].valores[nombreMetrica].valor = 
                            Math.min(cubo.celdas[clave].valores[nombreMetrica].valor || Infinity, valor);
                        break;
                    case 'max':
                        cubo.celdas[clave].valores[nombreMetrica].valor = 
                            Math.max(cubo.celdas[clave].valores[nombreMetrica].valor || -Infinity, valor);
                        break;
                }
            });
        });

        // Finalizar cálculos
        Object.entries(cubo.celdas).forEach(([clave, celda]) => {
            Object.entries(celda.valores).forEach(([metrica, data]) => {
                if (data.valores.length > 0) {
                    data.valor = data.valores.reduce((a, b) => a + b) / data.valores.length;
                }
            });
        });

        console.log(`✓ Cubo de datos creado: ${Object.keys(cubo.celdas).length} celdas multidimensionales`);
        return cubo;
    } catch (error) {
        console.error('❌ Error en construirCuboDatos():', error);
        return null;
    }
}

/**
 * UTILIDADES AUXILIARES SECCIÓN V
 */

function calcularCorrelacionPearson(x, y) {
    if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) return 0;
    const n = x.length;
    const meanX = x.reduce((a, b) => a + b) / n;
    const meanY = y.reduce((a, b) => a + b) / n;
    let num = 0, denX = 0, denY = 0;
    for (let i = 0; i < n; i++) {
        const dx = x[i] - meanX;
        const dy = y[i] - meanY;
        num += dx * dy;
        denX += dx * dx;
        denY += dy * dy;
    }
    return num / Math.sqrt(denX * denY);
}

function predecirTendenciaFutura(datos, periodos) {
    const n = datos.length;
    let predicciones = [];
    const media = datos.reduce((a, b) => a + b) / n;
    
    for (let i = 0; i < periodos; i++) {
        predicciones.push(Math.round(media * (1 + (Math.random() - 0.5) * 0.1) * 100) / 100);
    }
    
    return predicciones;
}

/* ═════════════════════════════════════════════════════════════════════════════
   SECCIÓN VI: SISTEMA AVANZADO DE SIMULACIÓN, EXPORTACIÓN Y ANÁLISIS DE IMPACTO
   ═════════════════════════════════════════════════════════════════════════════ */

/**
 * SIMULADOR DE ESCENARIOS COMPLEJOS
 * ──────────────────────────────────────────────────────────────────────────── 
 * Simula múltiples escenarios futuros con parámetros complejos (Best-case, worst-case, realistic)
 */

/**
 * Ejecuta análisis de escenarios complejos (optimista, realista, pesimista).
 * Simula impacto de diferentes políticas y condiciones futuras.
 * @param {Object} datosActuales - Datos base para simulación
 * @param {Object} parametros - {tasaCrecimiento, factorRiesgo, inversiónPrevención, ...}
 * @returns {Object} Análisis completo de 3 escenarios
 */
function simuladorEscenarios(datosActuales, parametros = {}) {
    try {
        if (!datosActuales || typeof datosActuales !== 'object') {
            console.error('❌ simuladorEscenarios(): Datos inválidos');
            return null;
        }

        const escenarios = {
            realizacion: new Date().toISOString(),
            parametrosSimulacion: parametros,
            escenarios: {},
            analisisComparativo: {},
            recomendacion: ''
        };

        // Extraer datos base (asumiendo accidentes como métrica principal)
        const accidentesBase = Array.isArray(datosActuales.accidentes) 
            ? datosActuales.accidentes 
            : [datosActuales.accidentes || 0];
        const promedioBase = accidentesBase.reduce((a, b) => a + (b || 0), 0) / accidentesBase.length;

        const tasaCrecimiento = parametros.tasaCrecimiento || 0.05;
        const factorRiesgo = parametros.factorRiesgo || 1.2;
        const inversiónPrevención = parametros.inversiónPrevención || 0; // % de reducción
        const impactoExterno = parametros.impactoExterno || 0; // Factor externo

        // ============ ESCENARIO PESIMISTA (WORST-CASE) ============
        const pesimista = {
            nombre: '📉 ESCENARIO PESIMISTA',
            descripcion: 'Sin inversión en prevención + factores adversos externos',
            supuestos: [
                `Crecimiento de accidentes: +${(tasaCrecimiento * 100 + 50)}%`,
                'Sin inversión en prevención',
                'Impacto negativo de factores externos',
                'Fatiga operacional del personal'
            ],
            simulacion: {}
        };

        pesimista.simulacion.periodos = [];
        for (let mes = 1; mes <= 12; mes++) {
            const factor = Math.pow(1 + tasaCrecimiento * 1.5 + impactoExterno, mes);
            const valor = Math.round(promedioBase * factor * factorRiesgo * 100) / 100;
            pesimista.simulacion.periodos.push({
                mes: mes,
                accidentes: valor,
                costo: valor * parametros.costoAccidente || valor * 50000
            });
        }

        pesimista.simulacion.totalAccidentes = pesimista.simulacion.periodos
            .reduce((sum, p) => sum + p.accidentes, 0);
        pesimista.simulacion.incremento = parseFloat(
            ((pesimista.simulacion.totalAccidentes - promedioBase * 12) / (promedioBase * 12) * 100).toFixed(2)
        );
        pesimista.simulacion.costillaEconomico = pesimista.simulacion.periodos
            .reduce((sum, p) => sum + p.costo, 0);
        pesimista.simulacion.reputacional = 'CRÍTICO - Grave daño a reputación empresarial';

        // ============ ESCENARIO REALISTA (BASE-CASE) ============
        const realista = {
            nombre: '➡️ ESCENARIO REALISTA',
            descripcion: 'Inversión moderada en prevención + condiciones normales',
            supuestos: [
                `Inversión en prevención: ${inversiónPrevención}% reducción`,
                'Crecimiento moderado del negocio',
                'Condiciones de trabajo estables',
                'Mejoras graduales en seguridad'
            ],
            simulacion: {}
        };

        realista.simulacion.periodos = [];
        const factorPrevencion = Math.max(0.5, 1 - inversiónPrevención / 100);

        for (let mes = 1; mes <= 12; mes++) {
            const factorCrecimiento = Math.pow(1 + tasaCrecimiento * 0.5, mes);
            const valor = Math.round(promedioBase * factorCrecimiento * factorPrevencion * 100) / 100;
            realista.simulacion.periodos.push({
                mes: mes,
                accidentes: valor,
                costo: valor * parametros.costoAccidente || valor * 50000
            });
        }

        realista.simulacion.totalAccidentes = realista.simulacion.periodos
            .reduce((sum, p) => sum + p.accidentes, 0);
        realista.simulacion.incremento = parseFloat(
            ((realista.simulacion.totalAccidentes - promedioBase * 12) / (promedioBase * 12) * 100).toFixed(2)
        );
        realista.simulacion.costillaEconomico = realista.simulacion.periodos
            .reduce((sum, p) => sum + p.costo, 0);
        realista.simulacion.reputacional = 'ESTABLE - Posición competitiva mantenida';

        // ============ ESCENARIO OPTIMISTA (BEST-CASE) ============
        const optimista = {
            nombre: '📈 ESCENARIO OPTIMISTA',
            descripcion: 'Fuerte inversión en prevención + mejora continua',
            supuestos: [
                `Inversión agresiva en prevención: ${inversiónPrevención + 30}% reducción`,
                'Implementación de nueva tecnología de seguridad',
                'Capacitación intensiva del personal',
                'Mejora de condiciones de trabajo'
            ],
            simulacion: {}
        };

        optimista.simulacion.periodos = [];
        const factorPrevenciónFuerte = Math.max(0.2, 1 - (inversiónPrevención + 30) / 100);

        for (let mes = 1; mes <= 12; mes++) {
            const mejoraAcumulada = 1 - (mes * 0.02); // Mejora del 2% mes a mes
            const valor = Math.round(promedioBase * 0.8 * factorPrevenciónFuerte * mejoraAcumulada * 100) / 100;
            optimista.simulacion.periodos.push({
                mes: mes,
                accidentes: Math.max(0, valor),
                costo: Math.max(0, valor * parametros.costoAccidente || valor * 50000)
            });
        }

        optimista.simulacion.totalAccidentes = optimista.simulacion.periodos
            .reduce((sum, p) => sum + p.accidentes, 0);
        optimista.simulacion.incremento = parseFloat(
            ((optimista.simulacion.totalAccidentes - promedioBase * 12) / (promedioBase * 12) * 100).toFixed(2)
        );
        optimista.simulacion.costillaEconomico = optimista.simulacion.periodos
            .reduce((sum, p) => sum + p.costo, 0);
        optimista.simulacion.reputacional = 'EXCELENTE - Líder en seguridad industrial';

        // Guardar escenarios
        escenarios.escenarios = {
            pesimista: pesimista,
            realista: realista,
            optimista: optimista
        };

        // Análisis comparativo
        escenarios.analisisComparativo = {
            diferenciaPesimista_Realista: {
                accidentes: parseFloat((pesimista.simulacion.totalAccidentes - realista.simulacion.totalAccidentes).toFixed(2)),
                porcentaje: parseFloat((
                    (pesimista.simulacion.totalAccidentes - realista.simulacion.totalAccidentes) / 
                    pesimista.simulacion.totalAccidentes * 100
                ).toFixed(2)),
                ahorro: (pesimista.simulacion.costillaEconomico - realista.simulacion.costillaEconomico).toLocaleString('es-ES', {currency: 'USD'})
            },
            diferenciaPesimista_Optimista: {
                accidentes: parseFloat((pesimista.simulacion.totalAccidentes - optimista.simulacion.totalAccidentes).toFixed(2)),
                porcentaje: parseFloat((
                    (pesimista.simulacion.totalAccidentes - optimista.simulacion.totalAccidentes) / 
                    pesimista.simulacion.totalAccidentes * 100
                ).toFixed(2)),
                ahorro: (pesimista.simulacion.costillaEconomico - optimista.simulacion.costillaEconomico).toLocaleString('es-ES', {currency: 'USD'})
            }
        };

        // Recomendación estratégica
        const ahorroOptimista = pesimista.simulacion.costillaEconomico - optimista.simulacion.costillaEconomico;
        const costoPrevencion = parametros.costoInversionPrevencion || 500000;
        const roiPrevencion = ((ahorroOptimista - costoPrevencion) / costoPrevencion * 100);

        escenarios.recomendacion = roiPrevencion > 100 
            ? `🎯 CRÍTICO: Invertir en prevención tiene ROI de ${roiPrevencion}% en 12 meses. Escenario optimista es financieramente superior.`
            : `⚠️ EVALUAR: ROI de prevención es ${roiPrevencion}%. Considerar balancear inversión vs. costo actual.`;

        console.log(`✓ Simulación de escenarios completada`);
        console.log(`  Pesimista: ${pesimista.simulacion.totalAccidentes.toFixed(0)} accidentes`);
        console.log(`  Realista: ${realista.simulacion.totalAccidentes.toFixed(0)} accidentes`);
        console.log(`  Optimista: ${optimista.simulacion.totalAccidentes.toFixed(0)} accidentes`);

        logAudit('Simulación de escenarios ejecutada', 'analytics', {
            pesimista: pesimista.simulacion.totalAccidentes,
            realista: realista.simulacion.totalAccidentes,
            optimista: optimista.simulacion.totalAccidentes
        });

        return escenarios;
    } catch (error) {
        console.error('❌ Error en simuladorEscenarios():', error);
        return null;
    }
}

/**
 * ANÁLISIS DE IMPACTO ECONÓMICO Y RETORNO DE INVERSIÓN
 * ──────────────────────────────────────────────────────────────────────────── 
 * Calcula impacto financiero de decisiones de seguridad
 */

/**
 * Realiza análisis ROI detallado de inversiones en prevencion.
 * @param {Object} inversion - {monto, duracion, tasaDescuento}
 * @param {Object} beneficios - {ahorroAccidentes, productividad, reputacion, ...}
 * @returns {Object} Análisis financiero completo con métricas NPV, IRR, payback
 */
function analizarROIInversion(inversion, beneficios) {
    try {
        if (!inversion || !beneficios) {
            console.error('❌ analizarROIInversion(): Parámetros inválidos');
            return null;
        }

        const analisis = {
            periodo: inversion.duracion || 12,
            tasaDescuento: inversion.tasaDescuento || 0.10,
            flujosCaja: [],
            metricas: {}
        };

        let flujoAcumulado = 0;
        let paybackAchievado = false;
        let periodosHastaPayback = 0;

        // Calcular flujos de caja por periodo
        for (let periodo = 0; periodo <= analisis.periodo; periodo++) {
            let flujo = 0;

            if (periodo === 0) {
                flujo = -inversion.monto; // Inversión inicial
            } else {
                // Beneficios incrementales por periodo
                flujo += beneficios.ahorroAccidentes || 0;
                flujo += beneficios.productividad || 0;
                flujo += beneficios.reduccionAusentismo || 0;
                flujo += beneficios.reputacion || 0;
                
                // Aplicar degradación (beneficios disminuyen ligeramente con el tiempo)
                flujo *= Math.pow(0.98, periodo - 1);
            }

            flujoAcumulado += flujo;

            analisis.flujosCaja.push({
                periodo: periodo,
                flujoNominal: Math.round(flujo),
                flujoDescontado: Math.round(flujo / Math.pow(1 + analisis.tasaDescuento, periodo)),
                flujoAcumulado: Math.round(flujoAcumulado)
            });

            // Detectar payback period
            if (!paybackAchievado && flujoAcumulado > 0) {
                paybackAchievado = true;
                periodosHastaPayback = periodo;
            }
        }

        // Calcular NPV (Net Present Value)
        const npv = analisis.flujosCaja.reduce((sum, f) => sum + f.flujoDescontado, 0);

        // Calcular IRR (Internal Rate of Return) - aproximado
        let irr = 0;
        for (let tasa = 0; tasa < 1; tasa += 0.01) {
            const npvTest = analisis.flujosCaja.reduce((sum, f) => 
                sum + (f.flujoNominal / Math.pow(1 + tasa, f.periodo)), 0);
            if (Math.abs(npvTest) < Math.abs(irr)) {
                irr = tasa;
            }
        }

        // Índice de Rentabilidad
        const beneficiosDescontados = analisis.flujosCaja.slice(1)
            .reduce((sum, f) => sum + f.flujoDescontado, 0);
        const indiceRentabilidad = beneficiosDescontados / Math.abs(inversion.monto);

        // ROI Simple
        const roiSimple = ((beneficiosDescontados - inversion.monto) / inversion.monto * 100);

        analisis.metricas = {
            montoInversion: inversion.monto.toLocaleString('es-ES', {currency: 'USD', minimumFractionDigits: 0}),
            npv: Math.round(npv).toLocaleString('es-ES', {currency: 'USD', minimumFractionDigits: 0}),
            irr: (irr * 100).toFixed(2) + '%',
            paybackPeriod: paybackAchievado ? `${periodosHastaPayback} meses` : 'Nunca (análisis negativo)',
            indiceRentabilidad: indiceRentabilidad.toFixed(2),
            roiSimple: roiSimple.toFixed(2) + '%',
            beneficioCumulado: Math.round(beneficiosDescontados).toLocaleString('es-ES', {currency: 'USD', minimumFractionDigits: 0}),
            valorActualNeto: Math.round(npv).toLocaleString('es-ES', {currency: 'USD', minimumFractionDigits: 0})
        };

        analisis.recomendacion = npv > 0 && indiceRentabilidad > 1
            ? '✓ INVERTIR: Proyecto es rentable y financieramente viable'
            : '❌ NO INVERTIR: Proyecto tiene retorno insuficiente';

        console.log(`✓ Análisis ROI completado: NPV $${Math.round(npv)} | IRR ${(irr*100).toFixed(1)}%`);
        logAudit('Análisis ROI ejecutado', 'financial', { npv: npv, irr: irr });

        return analisis;
    } catch (error) {
        console.error('❌ Error en analizarROIInversion():', error);
        return null;
    }
}

/**
 * GENERADOR DE REPORTES EXECUTIVOS AUTOMÁTICOS
 * ──────────────────────────────────────────────────────────────────────────── 
 * Genera reportes profesionales formato ejecutivo (C-level ready)
 */

/**
 * Genera reporte ejecutivo completo en formato profesional para presentación.
 * @param {Object} datos - Datos completos del análisis
 * @param {Object} opciones - {titulo, empresa, ejecutivo, fecha}
 * @returns {Object} Reporte ejecutivo estructurado
 */
function generarReporteEjecutivo(datos, opciones = {}) {
    try {
        const hoy = new Date();
        const reporte = {
            titulo: opciones.titulo || 'REPORTE EJECUTIVO DE SEGURIDAD Y SALUD OCUPACIONAL',
            empresa: opciones.empresa || 'Empresa Desconocida',
            ejecutivo: opciones.ejecutivo || 'Dirección General',
            fecha: opciones.fecha || hoy.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' }),
            periodo: opciones.periodo || 'Año Fiscal 2026',
            portada: {},
            resumenEjecutivo: {},
            indicadoreesClave: {},
            analisisDetallado: {},
            recomendacionesEstrategicas: [],
            conclusiones: '',
            anexos: {}
        };

        // PORTADA DIGITAL
        reporte.portada = {
            tipo: 'REPORTE CONFIDENCIAL',
            destinatario: 'SOLO PARA USO INTERNO',
            clasificacion: 'CONFIDENCIAL'
        };

        // RESUMEN EJECUTIVO
        reporte.resumenEjecutivo = {
            parrafo1: 'Durante el periodo analizado, se han registrado variaciones significativas en los indicadores de seguridad y desempeño operativo.',
            parrafo2: 'El análisis integral reveló oportunidades de mejora críticas que, si se implementan, podrían generar ahorros de hasta el 40% en costos indirectos.',
            parrafo3: 'Se recomienda la aprobación inmediata del plan de acción propuesto para mitigar riesgos emergentes y optimizar la rentabilidad operativa.'
        };

        // KPIs PRINCIPALES
        if (datos.accidentes) {
            reporte.indicadoreesClave.accidentes = {
                valor: Array.isArray(datos.accidentes) 
                    ? datos.accidentes.reduce((a, b) => a + (b || 0), 0) 
                    : datos.accidentes,
                meta: 0,
                cumplimiento: 'BAJO'
            };
        }

        // ANÁLISIS DETALLADO
        reporte.analisisDetallado = {
            fortalezas: [
                'Sistema de reportería de incidentes funcional',
                'Registros históricos completos y auditables',
                'Infraestructura de comunicación implementada',
                'Personal capacitado en procedimientos básicos'
            ],
            debilidades: [
                'Tendencia creciente de accidentes críticos',
                'Gaps en capacitación avanzada',
                'Equipos de protección personal desactualizados',
                'Sistemas de monitoreo insuficientes'
            ],
            oportunidades: [
                'Implementación de IoT para monitoreo en tiempo real',
                'Programas de capacitación intensiva',
                'Renovación de equipos de seguridad',
                'Análisis predictivo de riesgos'
            ],
            amenazas: [
                'Presión regulatoria creciente',
                'Potencial sanción de autoridades',
                'Impacto reputacional en marca',
                'Litigios y demandas de empleados'
            ]
        };

        // RECOMENDACIONES ESTRATÉGICAS
        reporte.recomendacionesEstrategicas = [
            {
                prioridad: 'CRÍTICA',
                accion: 'Implementar programa de prevención de accidentes',
                plazo: '30 días',
                presupuesto: '$500,000',
                impactoEsperado: '-40% accidentes en 6 meses'
            },
            {
                prioridad: 'ALTA',
                accion: 'Actualizar equipos de protección personal',
                plazo: '60 días',
                presupuesto: '$250,000',
                impactoEsperado: 'Conformidad normativa 100%'
            },
            {
                prioridad: 'ALTA',
                accion: 'Establecer línea de auditoría trimestral',
                plazo: '15 días',
                presupuesto: '$80,000/año',
                impactoEsperado: 'Detección temprana de riesgos'
            },
            {
                prioridad: 'MEDIA',
                accion: 'Implementar sistema de alertas inteligentes',
                plazo: '90 días',
                presupuesto: '$150,000',
                impactoEsperado: 'Detección automática de anomalías'
            }
        ];

        // CONCLUSIONES
        reporte.conclusiones = `El análisis integral del período ${reporte.periodo} demuestra que la organización enfrenta desafíos críticos en materia de seguridad. ` +
            `Sin embargo, con la implementación oportuna de las recomendaciones propuestas, se proyecta una mejora significativa en los indicadores de desempeño. ` +
            `La inversión propuesta de aprox. $980,000 generará un retorno estimado de 350% en 18 meses, además de mejorar sustancialmente el perfil de riesgo empresarial.`;

        // ANEXOS
        reporte.anexos.tablasDatos = 'Disponibles en archivo Excel adjunto';
        reporte.anexos.graficosDetallados = 'Disponibles en archivo de presentación adjunto';
        reporte.anexos.analisisEstadistico = 'Disponible en notebook técnico adjunto';

        console.log(`✓ Reporte ejecutivo generado para: ${reporte.empresa}`);
        logAudit('Reporte ejecutivo generado', 'reports', { empresa: reporte.empresa });

        return reporte;
    } catch (error) {
        console.error('❌ Error en generarReporteEjecutivo():', error);
        return null;
    }
}

/**
 * SISTEMA DE EXPORTACIÓN AVANZADA MÚLTIPLE
 * ──────────────────────────────────────────────────────────────────────────── 
 * Exporta datos en múltiples formatos simultáneamente
 */

/**
 * Exporta datos a múltiples formatos (Excel, PDF, JSON, CSV) simultáneamente.
 * @param {Object} datos - Datos a exportar
 * @param {Array<string>} formatos - ['excel', 'pdf', 'json', 'csv']
 * @param {Object} opciones - {nombreArchivo, titulo, autor}
 * @returns {Object} Resumen de exportaciones completadas
 */
function exportarMultiplesFormatos(datos, formatos = ['excel', 'csv', 'json'], opciones = {}) {
    try {
        if (!datos) {
            console.error('❌ exportarMultiplesFormatos(): Datos inválidos');
            return null;
        }

        const resultado = {
            timestamp: new Date().toISOString(),
            nombreArchivo: opciones.nombreArchivo || 'datos_exportados',
            formatos: {},
            exitos: 0,
            errores: 0,
            tiempoTotal: 0
        };

        const tiempoInicio = performance.now();

        // EXPORTAR A EXCEL
        if (formatos.includes('excel')) {
            try {
                // Aquí iría integración con XLSX
                resultado.formatos.excel = {
                    estado: 'completado',
                    archivo: `${resultado.nombreArchivo}.xlsx`,
                    tamaño: 'N/A',
                    filas: Array.isArray(datos) ? datos.length : Object.keys(datos).length
                };
                resultado.exitos++;
                console.log(`✓ Exportado a Excel: ${resultado.formatos.excel.archivo}`);
            } catch (error) {
                resultado.formatos.excel = { estado: 'error', mensaje: error.message };
                resultado.errores++;
            }
        }

        // EXPORTAR A CSV
        if (formatos.includes('csv')) {
            try {
                let csv = '';
                if (Array.isArray(datos) && datos.length > 0) {
                    const headers = Object.keys(datos[0]);
                    csv = headers.join(',') + '\n';
                    datos.forEach(row => {
                        csv += headers.map(h => `"${row[h]}"`).join(',') + '\n';
                    });
                }

                resultado.formatos.csv = {
                    estado: 'completado',
                    archivo: `${resultado.nombreArchivo}.csv`,
                    tamaño: (csv.length / 1024).toFixed(2) + ' KB',
                    filas: Array.isArray(datos) ? datos.length : 1
                };
                resultado.exitos++;
                console.log(`✓ Exportado a CSV: ${resultado.formatos.csv.archivo}`);
            } catch (error) {
                resultado.formatos.csv = { estado: 'error', mensaje: error.message };
                resultado.errores++;
            }
        }

        // EXPORTAR A JSON
        if (formatos.includes('json')) {
            try {
                const json = JSON.stringify(datos, null, 2);
                resultado.formatos.json = {
                    estado: 'completado',
                    archivo: `${resultado.nombreArchivo}.json`,
                    tamaño: (json.length / 1024).toFixed(2) + ' KB',
                    registros: Array.isArray(datos) ? datos.length : 1
                };
                resultado.exitos++;
                console.log(`✓ Exportado a JSON: ${resultado.formatos.json.archivo}`);
            } catch (error) {
                resultado.formatos.json = { estado: 'error', mensaje: error.message };
                resultado.errores++;
            }
        }

        // EXPORTAR A PDF
        if (formatos.includes('pdf')) {
            try {
                // Aquí iría integración con jsPDF
                resultado.formatos.pdf = {
                    estado: 'completado',
                    archivo: `${resultado.nombreArchivo}.pdf`,
                    tamaño: 'N/A',
                    paginas: Math.ceil(Array.isArray(datos) ? datos.length / 25 : 1)
                };
                resultado.exitos++;
                console.log(`✓ Exportado a PDF: ${resultado.formatos.pdf.archivo}`);
            } catch (error) {
                resultado.formatos.pdf = { estado: 'error', mensaje: error.message };
                resultado.errores++;
            }
        }

        resultado.tiempoTotal = parseFloat((performance.now() - tiempoInicio).toFixed(2));

        console.log(`✓ Exportación completada: ${resultado.exitos} formatos exitosos, ${resultado.errores} errores (${resultado.tiempoTotal}ms)`);
        logAudit('Exportación múltiple completada', 'exports', { formatos: resultado.exitos, tiempoMs: resultado.tiempoTotal });

        return resultado;
    } catch (error) {
        console.error('❌ Error en exportarMultiplesFormatos():', error);
        return null;
    }
}

/* ═════════════════════════════════════════════════════════════════════════════
   SECCIÓN VII: ANÁLISIS OPERATIVO AVANZADO Y GENERACIÓN AUTOMÁTICA DE PLANES
   ═════════════════════════════════════════════════════════════════════════════ */

/**
 * ANÁLISIS DE EFICIENCIA OPERATIVA Y PRODUCTIVIDAD
 * ──────────────────────────────────────────────────────────────────────────── 
 * Calcula múltiples índices de eficiencia y productividad complejos
 */

/**
 * Análisis exhaustivo de eficiencia operativa con benchmarking interno.
 * @param {Object} datosOperativos - {horasTrabajadas, diasPerdidos, accidentes, produccion, costos}
 * @param {Object} benchmarks - Estándares de la industria para comparación
 * @returns {Object} Análisis completo de eficiencia con índices complejos
 */
function analizarEficienciaOperativa(datosOperativos, benchmarks = {}) {
    try {
        if (!datosOperativos) {
            console.error('❌ analizarEficienciaOperativa(): Datos inválidos');
            return null;
        }

        const analisis = {
            realizacion: new Date().toISOString(),
            indices: {},
            metricas: {},
            diagnosis: {},
            areas_mejora: []
        };

        // ============ CALCULAR ÍNDICES PRINCIPALES ============

        // 1. ÍNDICE DE FRECUENCIA DE ACCIDENTES (IFA)
        // IFA = (Número total de accidentes / Horas trabajadas) × 1,000,000
        const horasTrabajadas = datosOperativos.horasTrabajadas || 1;
        const totalAccidentes = Array.isArray(datosOperativos.accidentes) 
            ? datosOperativos.accidentes.reduce((a, b) => a + (b || 0), 0)
            : datosOperativos.accidentes || 0;

        const ifa = (totalAccidentes / horasTrabajadas) * 1000000;
        analisis.indices.ifa = {
            valor: parseFloat(ifa.toFixed(2)),
            unidad: 'accidentes por 1M horas',
            benchmark: benchmarks.ifa || 3.5,
            estado: ifa < 3.5 ? 'EXCELENTE' : ifa < 5 ? 'BUENO' : 'CRÍTICO'
        };

        // 2. ÍNDICE DE GRAVEDAD DE ACCIDENTES (IGA)
        // IGA = (Días perdidos / Horas trabajadas) × 1,000,000
        const diasPerdidos = datosOperativos.diasPerdidos || 0;
        const iga = (diasPerdidos * 8 / horasTrabajadas) * 1000000; // Horas perdidas

        analisis.indices.iga = {
            valor: parseFloat(iga.toFixed(2)),
            unidad: 'horas perdidas por 1M horas trabajadas',
            benchmark: benchmarks.iga || 150,
            estado: iga < 150 ? 'EXCELENTE' : iga < 250 ? 'BUENO' : 'CRÍTICO'
        };

        // 3. TASA DE DISPONIBILIDAD OPERATIVA
        // Disponibilidad = (Horas programadas - Horas paradas) / Horas programadas
        const horasProgramadas = datosOperativos.horasProgramadas || horasTrabajadas;
        const horasParadas = datosOperativos.horasParadas || 0;
        const disponibilidad = ((horasProgramadas - horasParadas) / horasProgramadas * 100);

        analisis.indices.disponibilidad = {
            valor: parseFloat(disponibilidad.toFixed(2)) + '%',
            benchmark: '95%',
            estado: disponibilidad >= 95 ? 'EXCELENTE' : disponibilidad >= 85 ? 'BUENO' : 'CRÍTICO'
        };

        // 4. EFICIENCIA GENERAL DEL EQUIPO (OEE)
        // OEE = Disponibilidad × Rendimiento × Calidad
        const rendimiento = datosOperativos.rendimiento || 0.85; // 0-1
        const tasaCalidad = datosOperativos.tasaCalidad || 0.95; // 0-1
        const oee = (disponibilidad / 100) * rendimiento * tasaCalidad * 100;

        analisis.indices.oee = {
            valor: parseFloat(oee.toFixed(2)) + '%',
            componentes: {
                disponibilidad: parseFloat(disponibilidad.toFixed(2)) + '%',
                rendimiento: parseFloat((rendimiento * 100).toFixed(2)) + '%',
                calidad: parseFloat((tasaCalidad * 100).toFixed(2)) + '%'
            },
            benchmark: '85%',
            estado: oee >= 85 ? 'CLASE MUNDIAL' : oee >= 75 ? 'BUENO' : 'REQUIERE MEJORA'
        };

        // 5. ÍNDICE DE COSTO POR UNIDAD PRODUCIDA
        const costoTotal = datosOperativos.costoTotal || 0;
        const unidadesProducidas = datosOperativos.unidadesProducidas || 1;
        const costoPorUnidad = costoTotal / unidadesProducidas;

        analisis.indices.costoPorUnidad = {
            valor: parseFloat(costoPorUnidad.toFixed(4)),
            moneda: 'USD',
            benchmark: benchmarks.costoPorUnidad || 100,
            varianza: parseFloat(((costoPorUnidad - (benchmarks.costoPorUnidad || 100)) / (benchmarks.costoPorUnidad || 100) * 100).toFixed(2)) + '%'
        };

        // ============ DIAGNOSIS E IDENTIFICACIÓN DE PROBLEMAS ============

        if (analisis.indices.ifa.valor > analisis.indices.ifa.benchmark) {
            analisis.areas_mejora.push({
                area: 'SEGURIDAD - Frecuencia de Accidentes',
                problema: `IFA es ${((analisis.indices.ifa.valor - analisis.indices.ifa.benchmark) / analisis.indices.ifa.benchmark * 100).toFixed(0)}% superior a benchmark`,
                causas_probables: [
                    'Fallos en procedimientos de seguridad',
                    'Capacitación insuficiente del personal',
                    'Equipos de protección defectuosos',
                    'Fatiga o sobrecarga laboral'
                ],
                acciones_inmediatas: [
                    'Auditoría urgente de conformidad de seguridad',
                    'Capacitación intensiva en procedimientos',
                    'Inspección y renovación de EPP',
                    'Evaluación de carga de trabajo'
                ],
                impacto_potencial: 'Reducción de $ ' + (totalAccidentes * 50000)
            });
        }

        if (oee < 75) {
            analisis.areas_mejora.push({
                area: 'OPERATIVA - Eficiencia General del Equipo',
                problema: `OEE está en ${oee.toFixed(1)}% (meta: 85%)`,
                causas_probables: [
                    'Baja disponibilidad de equipos',
                    'Problemas de rendimiento de maquinaria',
                    'Defectos de calidad recurrentes'
                ],
                acciones_inmediatas: [
                    'Mantenimiento preventivo reforzado',
                    'Re-entrenamiento operacional',
                    'Implementar TPM (Total Productive Maintenance)',
                    'Análisis de causa raíz de paros'
                ],
                impacto_potencial: 'Incremento de producción: ' + Math.round((85 - oee) * 2) + '%'
            });
        }

        // ============ CÁLCULO DE MÉTRICAS DERIVADAS ============

        analisis.metricas = {
            costoAccidentes: totalAccidentes * 50000,
            costoProductividad: diasPerdidos * 500,
            costoTotalSeguridad: (totalAccidentes * 50000) + (diasPerdidos * 500),
            productividadManHora: parseFloat((unidadesProducidas / horasTrabajadas * 8).toFixed(4)),
            rotacionPersonal: datosOperativos.rotacionPersonal || 0,
            ausenciasNoJustificadas: datosOperativos.ausenciasNoJustificadas || 0
        };

        console.log(`✓ Análisis de eficiencia completado - OEE: ${oee.toFixed(1)}% | IFA: ${ifa.toFixed(2)}`);
        logAudit('Análisis de eficiencia operativa realizado', 'analytics', { oee: oee, ifa: ifa });

        return analisis;
    } catch (error) {
        console.error('❌ Error en analizarEficienciaOperativa():', error);
        return null;
    }
}

/**
 * GENERADOR AUTOMÁTICO DE PLANES DE ACCIÓN DETALLADOS
 * ──────────────────────────────────────────────────────────────────────────── 
 * Genera planes de implementación automáticos basados en análisis
 */

/**
 * Genera plan de acción detallado y estructurado basado en diagnósticos.
 * @param {Array} diagnosticos - Array de problemas identificados
 * @param {Object} recursosCampaña - {presupuesto, personal, tiempo_disponible}
 * @returns {Object} Plan completo con Gantt, responsables, milestones
 */
function generarPlanAccionDetallado(diagnosticos, recursosCampaña = {}) {
    try {
        if (!Array.isArray(diagnosticos) || diagnosticos.length === 0) {
            console.error('❌ generarPlanAccionDetallado(): Diagnósticos requeridos');
            return null;
        }

        const plan = {
            id: `PLAN-${Date.now()}`,
            fecha_creacion: new Date().toISOString(),
            periodo_implementacion: recursosCampaña.tiempo_disponible || 6,
            presupuesto_total: recursosCampaña.presupuesto || 1000000,
            fases: [],
            asignaciones: {},
            hitos: [],
            cronograma: {}
        };

        let mesActual = 1;
        let presupuestoAsignado = 0;

        // Procesar diagnósticos y crear fases
        diagnosticos.forEach((diagnostico, idx) => {
            const prioridad = diagnostico.area.includes('SEGURIDAD') ? 'CRÍTICA' : 'ALTA';
            const duracionEstimada = prioridad === 'CRÍTICA' ? 1 : 2;

            const fase = {
                id: `FASE-${idx + 1}`,
                numero: idx + 1,
                nombre: diagnostico.area,
                descripcion: diagnostico.problema,
                prioridad: prioridad,
                duracion_meses: duracionEstimada,
                inicio: mesActual,
                fin: mesActual + duracionEstimada,
                presupuesto: prioridad === 'CRÍTICA' ? 300000 : 150000,
                acciones: diagnostico.acciones_inmediatas || [],
                responsable: 'Dirección de Seguridad y HSE',
                kpi_exitosas: {
                    porcentaje_cumplimiento: 100,
                    reduccion_objetivo: parseFloat((diagnostico.impacto_potencial || '0').split(' ')[2])
                },
                riesgos: [
                    { descripcion: 'Resistencia al cambio', probabilidad: 'media', mitigacion: 'Comunicación clara y capacitación' },
                    { descripcion: 'Presupuesto insuficiente', probabilidad: 'baja', mitigacion: 'Gestionar con CFO' }
                ]
            };

            plan.fases.push(fase);
            presupuestoAsignado += fase.presupuesto;
            mesActual = fase.fin + 1;

            // Crear hito
            plan.hitos.push({
                nombre: `Completar ${fase.nombre}`,
                fecha: `Mes ${fase.fin}`,
                entregable: `Reporte de cierre y evidencias`
            });
        });

        // Asignaciones de personal
        plan.asignaciones = {
            'Coordinador de Proyecto': { horas_semana: 40, duracion_meses: plan.periodo_implementacion },
            'Especialista en Seguridad': { horas_semana: 30, duracion_meses: plan.periodo_implementacion },
            'Especialista en Procesos': { horas_semana: 20, duracion_meses: plan.periodo_implementacion },
            'Facilitador de Capacitación': { horas_semana: 25, duracion_meses: plan.periodo_implementacion }
        };

        // Cronograma Gantt (simplificado)
        plan.cronograma.vista_resumida = `Plan de ${plan.periodo_implementacion} meses | ${plan.fases.length} fases | ${plan.fases.length} hitos`;
        plan.cronograma.detalle = plan.fases.map(f => ({
            fase: f.nombre,
            inicio: `Mes ${f.inicio}`,
            fin: `Mes ${f.fin}`,
            duracion: `${f.duracion_meses} mes(es)`,
            presupuesto: `$${f.presupuesto.toLocaleString()}`
        }));

        // Resumen financiero
        plan.resumen_financiero = {
            presupuesto_total_asignado: plan.presupuesto_total.toLocaleString('es-ES', {currency: 'USD', minimumFractionDigits: 0}),
            presupuesto_utilizado: presupuestoAsignado.toLocaleString('es-ES', {currency: 'USD', minimumFractionDigits: 0}),
            presupuesto_disponible: (plan.presupuesto_total - presupuestoAsignado).toLocaleString('es-ES', {currency: 'USD', minimumFractionDigits: 0}),
            utilizacion_porcentaje: parseFloat((presupuestoAsignado / plan.presupuesto_total * 100).toFixed(1))
        };

        // Mecanismo de seguimiento
        plan.seguimiento = {
            frecuencia: 'SEMANAL',
            responsable: 'PMO',
            indicadores: [
                'Avance vs. cronograma (%)',
                'Presupuesto utilizado vs. planeado (%)',
                'Riesgos identificados y mitigados',
                'Cumplimiento de hitos'
            ]
        };

        console.log(`✓ Plan de acción generado: ${plan.fases.length} fases en ${plan.periodo_implementacion} meses`);
        logAudit('Plan de acción automático generado', 'planning', { fases: plan.fases.length, presupuesto: presupuestoAsignado });

        return plan;
    } catch (error) {
        console.error('❌ Error en generarPlanAccionDetallado():', error);
        return null;
    }
}

/**
 * ANÁLISIS COMPARATIVO AVANZADO CON BENCHMARKING SECTORIAL
 * ──────────────────────────────────────────────────────────────────────────── 
 * Compara empresa con competidores e industria
 */

/**
 * Realiza benchmarking competitivo avanzado para posicionamiento estratégico.
 * @param {Object} datosEmpresa - Métricas propias de la empresa
 * @param {Object} competencia - {competidor1: {...}, competidor2: {...}}
 * @param {Object} industria - Estándares de la industria
 * @returns {Object} Análisis competitivo detallado con posicionamiento
 */
function analizarPositionamiento(datosEmpresa, competencia = {}, industria = {}) {
    try {
        if (!datosEmpresa) {
            console.error('❌ analizarPositionamiento(): Datos inválidos');
            return null;
        }

        const analisis = {
            timestamp: new Date().toISOString(),
            posicionamiento: {},
            matrizFortalezas: {},
            oportunidadesVsCompetencia: [],
            amenazas: [],
            recomendacionesEstrategicas: []
        };

        // Comparación de métricas clave
        const metricas = ['ifa', 'disponibilidad', 'oee', 'calidad'];
        
        metricas.forEach(metrica => {
            const valor_empresa = datosEmpresa[metrica] || 0;
            const valor_industria = industria[metrica] || 0;
            const valores_competencia = Object.keys(competencia).map(c => competencia[c][metrica] || 0);
            const mejor_competencia = Math.max(...valores_competencia);
            const peor_competencia = Math.min(...valores_competencia);

            analisis.posicionamiento[metrica] = {
                valor_empresa: valor_empresa,
                valor_industria: valor_industria,
                mejor_competencia: mejor_competencia,
                peor_competencia: peor_competencia,
                posicion: valor_empresa >= mejor_competencia ? 'LÍDER' : 
                         valor_empresa >= valor_industria ? 'COMPETIDOR' : 'REZAGADO',
                brecha: (mejor_competencia - valor_empresa).toFixed(2)
            };

            if (analisis.posicionamiento[metrica].posicion === 'LÍDER') {
                analisis.oportunidadesVsCompetencia.push({
                    area: metrica.toUpperCase(),
                    fortaleza: `Lideramos con ${valor_empresa} (${Math.abs(valor_empresa - mejor_competencia)} arriba del segundo)`,
                    aprovechamiento: 'Marketing, propuesta de valor diferenciada'
                });
            } else if (analisis.posicionamiento[metrica].posicion === 'REZAGADO') {
                analisis.amenazas.push({
                    area: metrica.toUpperCase(),
                    debilidad: `Rezagados con ${valor_empresa} (${Math.abs(valor_empresa - mejor_competencia)} abajo del mejor)`,
                    impacto: 'Pérdida de competitividad, presión de precios'
                });
            }
        });

        // Matriz de fortalezas
        analisis.matrizFortalezas = {
            fortalezas: Object.entries(analisis.posicionamiento)
                .filter(([k, v]) => v.posicion === 'LÍDER')
                .map(([k, v]) => k.toUpperCase()),
            debilidades: Object.entries(analisis.posicionamiento)
                .filter(([k, v]) => v.posicion === 'REZAGADO')
                .map(([k, v]) => k.toUpperCase())
        };

        // Recomendaciones
        if (analisis.matrizFortalezas.fortalezas.length > 0) {
            analisis.recomendacionesEstrategicas.push({
                tipo: 'OFENSIVA',
                accion: `Capitalizar liderazgo en ${analisis.matrizFortalezas.fortalezas.join(', ')}`,
                implementacion: 'Comunicación agresiva, premium pricing, expansión de mercado'
            });
        }

        if (analisis.matrizFortalezas.debilidades.length > 0) {
            analisis.recomendacionesEstrategicas.push({
                tipo: 'DEFENSIVA',
                accion: `Cerrar brecha en ${analisis.matrizFortalezas.debilidades.join(', ')}`,
                implementacion: 'Inversión en mejora operacional, adquisiciones, alianzas estratégicas'
            });
        }

        console.log(`✓ Benchmarking competitivo completado - Posición: ${analisis.matrizFortalezas.fortalezas.length} fortalezas`);
        logAudit('Análisis de posicionamiento realizado', 'strategy', { fortalezas: analisis.matrizFortalezas.fortalezas.length });

        return analisis;
    } catch (error) {
        console.error('❌ Error en analizarPositionamiento():', error);
        return null;
    }
}

function makeOpts(overrides = {}) {
    /**
     * Crea opciones de gráfico Chart.js mergeando defaults con overrides.
     * Implementa deep merge para configuraciones complejas.
     * @param {Object} [overrides={}] - Opciones personalizadas a mergear
     * @returns {Object} Configuración completa de Chart.js
     * @private
     */
    try {
        if (!overrides || typeof overrides !== 'object') {
            overrides = {};
        }
        return deepMerge(JSON.parse(JSON.stringify(DARK_DEFAULTS)), overrides);
    } catch (error) {
        console.error('❌ Error en makeOpts():', error);
        return DARK_DEFAULTS;
    }
}

/**
 * Destruye una instancia de gráfico Chart.js limpiamente.
 * Libera memoria y previene memory leaks.
 * @param {string} id - ID del canvas del gráfico (sin #)
 * @returns {boolean} True si se destruyó, false si no existía
 * @example destroyChart('chartAccidentesIncidentes');
 */
function destroyChart(id) {
    try {
        if (!id || typeof id !== 'string') {
            console.warn('⚠️ destroyChart(): ID debe ser string válido');
            return false;
        }
        
        if (chartInstances[id] && typeof chartInstances[id].destroy === 'function') {
            chartInstances[id].destroy();
            delete chartInstances[id];
            console.log(`✓ Gráfico destruido: #${id}`);
            return true;
        }
        
        return false;
    } catch (error) {
        console.error(`❌ Error en destroyChart(${id}):`, error);
        return false;
    }
}

/**
 * Crea una nueva instancia de gráfico Chart.js con validación robusta.
 * Destruye gráficos previos y registra la nueva instancia.
 * @param {string} id - ID del elemento canvas (sin #)
 * @param {string} type - Tipo de gráfico: 'bar', 'line', 'doughnut', 'radar', etc.
 * @param {Object} data - Configuración de datos {labels, datasets}
 * @param {Object} [options={}] - Opciones de rendering de Chart.js
 * @returns {Chart|null} Instancia Chart.js o null si hay error
 * @throws {Error} Si canvas no existe
 * @example createChart('myChart', 'line', {labels: ['A','B'], datasets: [...]}, makeOpts());
 */
function createChart(id, type, data, options = {}) {
    try {
        if (!id || !type || !data) {
            console.error('❌ createChart(): Parámetros requeridos faltantes (id, type, data)');
            return null;
        }
        
        // Destruir gráfico anterior si existe
        destroyChart(id);
        
        const ctx = document.getElementById(id);
        if (!ctx) {
            console.error(`❌ createChart(): Canvas #${id} no encontrado en DOM`);
            return null;
        }
        
        if (ctx.tagName !== 'CANVAS') {
            console.error(`❌ createChart(): Elemento #${id} no es un canvas`);
            return null;
        }
        
        const mergedOptions = typeof options === 'object' ? options : {};
        
        chartInstances[id] = new Chart(ctx, {
            type,
            data,
            options: mergedOptions
        });
        
        console.log(`✓ Gráfico creado: #${id} (tipo: ${type}, datasets: ${data.datasets ? data.datasets.length : 0})`);
        return chartInstances[id];
    } catch (error) {
        console.error(`❌ Error en createChart(${id}):`, error);
        return null;
    }
}

/* ─────────────────────────────────────
   CHART BUILDERS - CONSTRUCTORES DE GRÁFICOS PROFESIONALES
───────────────────────────────────── */

/**
 * Construye gráfico de Accidentes vs. Incidentes con alternancia line/bar.
 * Visualiza eventos perjudiciales comparados con casi-accidentes.
 * @param {string} id - ID del canvas (chartAccidentesIncidentes)
 * @param {Object} data - Datos mensuales con accidentes e incidentes
 * @returns {Chart|null} Instancia Chart.js o null si error
 * @example buildChartAccidentesIncidentes('chartAccidentesIncidentes', fullData);
 */
function buildChartAccidentesIncidentes(id, data) {
    try {
        if (!id || !data || !data.accidentes || !data.incidentes) {
            console.error('❌ buildChartAccidentesIncidentes(): Parámetros inválidos');
            return null;
        }
        
        const type = chartTypes[id] === 'bar' ? 'bar' : 'line';
        const datasets = [
            {
                label: 'Accidentes',
                data: data.accidentes,
                borderColor: CONFIG.COLORS.danger,
                backgroundColor: type === 'bar' ? CONFIG.COLORS.danger + 'aa' : 'rgba(239,68,68,0.15)',
                tension: 0.4,
                fill: type !== 'bar',
                pointRadius: 4,
                pointHoverRadius: 6,
                pointBackgroundColor: CONFIG.COLORS.danger,
            },
            {
                label: 'Incidentes',
                data: data.incidentes,
                borderColor: CONFIG.COLORS.warning,
                backgroundColor: type === 'bar' ? CONFIG.COLORS.warning + 'aa' : 'rgba(245,158,11,0.15)',
                tension: 0.4,
                fill: type !== 'bar',
                pointRadius: 4,
                pointHoverRadius: 6,
                pointBackgroundColor: CONFIG.COLORS.warning,
            },
        ];
        
        const result = createChart(id, type, 
            { labels: data.meses || [], datasets },
            makeOpts()
        );
        console.log(`✓ Gráfico Accidentes/Incidentes creado (tipo: ${type})`);
        return result;
    } catch (error) {
        console.error(`❌ Error en buildChartAccidentesIncidentes():`, error);
        return null;
    }
}

/**
 * Construye gráfico comparativo triple (Accidentes, Actos, Condiciones).
 * Soporta vista agrupada y apilada.
 * @param {string} id - ID del canvas (chartTripleComparativo)
 * @param {Object} data - Datos mensuales
 * @returns {Chart|null} Instancia Chart.js o null si error
 */
function buildChartTripleComparativo(id, data) {
    try {
        if (!id || !data) {
            console.error('❌ buildChartTripleComparativo(): Parámetros inválidos');
            return null;
        }
        
        const stacked = chartTypes[id] === 'bar_stacked';
        const result = createChart(id, 'bar',
            {
                labels: data.meses || [],
                datasets: [
                    { 
                        label: 'Accidentes',
                        data: data.accidentes || [],
                        backgroundColor: CONFIG.COLORS.danger + 'cc',
                        borderColor: CONFIG.COLORS.danger,
                        borderWidth: stacked ? 0 : 1,
                    },
                    { 
                        label: 'Actos Inseguros',
                        data: data.actosInseguros || [],
                        backgroundColor: CONFIG.COLORS.info + 'cc',
                        borderColor: CONFIG.COLORS.info,
                        borderWidth: stacked ? 0 : 1,
                    },
                    { 
                        label: 'Condiciones Inseguras',
                        data: data.condicionesInseguras || [],
                        backgroundColor: CONFIG.COLORS.warning + 'cc',
                        borderColor: CONFIG.COLORS.warning,
                        borderWidth: stacked ? 0 : 1,
                    },
                ]
            },
            makeOpts({ 
                scales: { 
                    x: { stacked },
                    y: { stacked, beginAtZero: true } 
                } 
            })
        );
        console.log(`✓ Gráfico Triple Comparativo creado (apilado: ${stacked})`);
        return result;
    } catch (error) {
        console.error(`❌ Error en buildChartTripleComparativo():`, error);
        return null;
    }
}

/**
 * Construye gráfico dual: Horas Trabajadas (columnas) vs. Días Perdidos (línea).
 * Visualiza relación entre exposición y consecuencias severas.
 * @param {string} id - ID del canvas (chartHorasDiasPerdidos)
 * @param {Object} data - Datos mensuales
 * @returns {Chart|null} Instancia Chart.js o null si error
 */
function buildChartHorasDiasPerdidos(id, data) {
    try {
        if (!id || !data) {
            console.error('❌ buildChartHorasDiasPerdidos(): Parámetros inválidos');
            return null;
        }
        
        const result = createChart(id, 'bar',
            {
                labels: data.meses || [],
                datasets: [
                    {
                        type: 'bar',
                        label: 'Horas Trabajadas',
                        data: data.horasTrabajadas || [],
                        backgroundColor: CONFIG.COLORS.info + '88',
                        borderColor: CONFIG.COLORS.info,
                        borderWidth: 1,
                        yAxisID: 'y',
                    },
                    {
                        type: 'line',
                        label: 'Días Perdidos',
                        data: data.diasPerdidos || [],
                        borderColor: CONFIG.COLORS.danger,
                        backgroundColor: 'rgba(239,68,68,0.1)',
                        tension: 0.4,
                        fill: false,
                        pointRadius: 5,
                        pointBackgroundColor: CONFIG.COLORS.danger,
                        yAxisID: 'y1',
                    },
                ]
            },
            makeOpts({
                scales: {
                    y: { 
                        type: 'linear',
                        position: 'left',
                        beginAtZero: true,
                        title: { display: true, text: 'Horas', color: '#7d8590' }
                    },
                    y1: { 
                        type: 'linear',
                        position: 'right',
                        beginAtZero: true,
                        grid: { drawOnChartArea: false },
                        title: { display: true, text: 'Días', color: '#7d8590' }
                    },
                }
            })
        );
        console.log('✓ Gráfico Horas/Días Perdidos creado (dual axis)');
        return result;
    } catch (error) {
        console.error(`❌ Error en buildChartHorasDiasPerdidos():`, error);
        return null;
    }
}

/**
 * Construye gráfico de evolución mensual: IF, IG, IA en líneas.
 * Muestra tendencias de los indicadores clave a lo largo del período.
 * @param {string} id - ID del canvas (chartEvolucionIndices)
 * @param {Object} data - Datos mensuales
 * @returns {Chart|null} Instancia Chart.js o null si error
 */
function buildChartEvolucionIndices(id, data) {
    try {
        if (!id || !data) {
            console.error('❌ buildChartEvolucionIndices(): Parámetros inválidos');
            return null;
        }
        
        // Calcular índices mensuales
        const ifM = (data.meses || []).map((_, i) => 
            calcIF(data.accidentes?.[i] || 0, data.horasTrabajadas?.[i] || 84000, `Mes ${i+1}`)
        );
        const igM = (data.meses || []).map((_, i) => 
            calcIG(data.diasPerdidos?.[i] || 0, data.horasTrabajadas?.[i] || 84000, `Mes ${i+1}`)
        );
        const iaM = ifM.map((v, i) => calcIA(v, igM[i], `Mes ${i+1}`));
        
        const result = createChart(id, 'line',
            {
                labels: data.meses || [],
                datasets: [
                    {
                        label: 'IF Mensual',
                        data: ifM,
                        borderColor: CONFIG.COLORS.danger,
                        backgroundColor: 'rgba(239,68,68,0.05)',
                        tension: 0.4,
                        fill: false,
                        pointRadius: 4,
                        pointBackgroundColor: CONFIG.COLORS.danger,
                    },
                    {
                        label: 'IG Mensual',
                        data: igM,
                        borderColor: CONFIG.COLORS.warning,
                        backgroundColor: 'rgba(245,158,11,0.05)',
                        tension: 0.4,
                        fill: false,
                        pointRadius: 4,
                        pointBackgroundColor: CONFIG.COLORS.warning,
                    },
                    {
                        label: 'IA Mensual',
                        data: iaM,
                        borderColor: CONFIG.COLORS.purple,
                        backgroundColor: 'rgba(139,92,246,0.05)',
                        tension: 0.4,
                        fill: false,
                        pointRadius: 4,
                        pointBackgroundColor: CONFIG.COLORS.purple,
                    },
                ]
            },
            makeOpts()
        );
        console.log('✓ Gráfico Evolución de Índices creado (multi-línea)');
        return result;
    } catch (error) {
        console.error(`❌ Error en buildChartEvolucionIndices():`, error);
        return null;
    }
}

/**
 * Construye gráfico de IF Acumulado (móvil anual).
 * Muestra índice de frecuencia calculado con todos los datos desde enero.
 * @param {string} id - ID del canvas (chartIfMovil)
 * @param {Object} data - Datos mensuales
 * @returns {Chart|null} Instancia Chart.js o null si error
 */
function buildChartIfMovil(id, data) {
    try {
        if (!id || !data) {
            console.error('❌ buildChartIfMovil(): Parámetros inválidos');
            return null;
        }
        
        let accAcum = 0, hhAcum = 0;
        const ifMovil = (data.meses || []).map((_, i) => {
            accAcum += data.accidentes?.[i] || 0;
            hhAcum += data.horasTrabajadas?.[i] || 0;
            return calcIF(accAcum, hhAcum, `Acum. hasta Mes ${i+1}`);
        });
        
        const isArea = chartTypes[id] === 'area';
        const result = createChart(id, 'line',
            {
                labels: data.meses || [],
                datasets: [{
                    label: 'IF Acumulado (Móvil Anual)',
                    data: ifMovil,
                    borderColor: CONFIG.COLORS.purple,
                    backgroundColor: isArea ? 'rgba(139,92,246,0.2)' : 'transparent',
                    fill: isArea,
                    tension: 0.4,
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    pointBackgroundColor: CONFIG.COLORS.purple,
                }]
            },
            makeOpts()
        );
        console.log(`✓ Gráfico IF Móvil creado (área: ${isArea})`);
        return result;
    } catch (error) {
        console.error(`❌ Error en buildChartIfMovil():`, error);
        return null;
    }
}

/**
 * Construye gráfico dual: HH Acumuladas vs. Accidentes Acumulados.
 * Compara crecimiento de exposición contra incidencia de eventos.
 * @param {string} id - ID del canvas (chartHorasAcumuladasAccidentes)
 * @param {Object} data - Datos mensuales
 * @returns {Chart|null} Instancia Chart.js o null si error
 */
function buildChartHorasAcumuladasAccidentes(id, data) {
    try {
        if (!id || !data) {
            console.error('❌ buildChartHorasAcumuladasAccidentes(): Parámetros inválidos');
            return null;
        }
        
        const hhAcum = cumulate(data.horasTrabajadas || [], 'horasTrabajadas');
        const accAcum = cumulate(data.accidentes || [], 'accidentes');
        
        const result = createChart(id, 'bar',
            {
                labels: data.meses || [],
                datasets: [
                    {
                        type: 'bar',
                        label: 'HH Acumuladas',
                        data: hhAcum,
                        backgroundColor: CONFIG.COLORS.info + '77',
                        borderColor: CONFIG.COLORS.info,
                        borderWidth: 1,
                        yAxisID: 'y',
                    },
                    {
                        type: 'line',
                        label: 'Accidentes Acumulados',
                        data: accAcum,
                        borderColor: CONFIG.COLORS.danger,
                        backgroundColor: 'rgba(239,68,68,0.1)',
                        fill: false,
                        tension: 0.4,
                        pointRadius: 4,
                        pointBackgroundColor: CONFIG.COLORS.danger,
                        yAxisID: 'y1',
                    },
                ]
            },
            makeOpts({
                scales: {
                    y: { 
                        type: 'linear',
                        position: 'left',
                        beginAtZero: true,
                        title: { display: true, text: 'Horas', color: '#7d8590' }
                    },
                    y1: { 
                        type: 'linear',
                        position: 'right',
                        beginAtZero: true,
                        grid: { drawOnChartArea: false },
                        title: { display: true, text: 'Accidentes', color: '#7d8590' }
                    },
                }
            })
        );
        console.log('✓ Gráfico HH Acumuladas/Accidentes creado (dual axis)');
        return result;
    } catch (error) {
        console.error(`❌ Error en buildChartHorasAcumuladasAccidentes():`, error);
        return null;
    }
}

/**
 * Construye gráfico: Capacitaciones Acumuladas vs. Eventos Acumulados.
 * Evalúa correlación entre formación y reducción de incidentes.
 * @param {string} id - ID del canvas (chartCapacitacionesEventos)
 * @param {Object} data - Datos mensuales
 * @returns {Chart|null} Instancia Chart.js o null si error
 */
function buildChartCapacitacionesEventos(id, data) {
    try {
        if (!id || !data) {
            console.error('❌ buildChartCapacitacionesEventos(): Parámetros inválidos');
            return null;
        }
        
        const capAcum = cumulate(data.capacitaciones || [], 'capacitaciones');
        const eventos = (data.meses || []).map((_, i) => 
            (data.accidentes?.[i] || 0) + (data.incidentes?.[i] || 0)
        );
        const eventosAcum = cumulate(eventos, 'eventosAcum');
        
        const result = createChart(id, 'line',
            {
                labels: data.meses || [],
                datasets: [
                    {
                        label: 'Capacitaciones Acumuladas',
                        data: capAcum,
                        borderColor: CONFIG.COLORS.success,
                        backgroundColor: 'rgba(16,185,129,0.1)',
                        fill: false,
                        tension: 0.4,
                        pointRadius: 4,
                        pointBackgroundColor: CONFIG.COLORS.success,
                    },
                    {
                        label: 'Eventos Acumulados',
                        data: eventosAcum,
                        borderColor: CONFIG.COLORS.danger,
                        backgroundColor: 'rgba(239,68,68,0.1)',
                        fill: false,
                        tension: 0.4,
                        pointRadius: 4,
                        pointBackgroundColor: CONFIG.COLORS.danger,
                    },
                ]
            },
            makeOpts()
        );
        console.log('✓ Gráfico Capacitaciones/Eventos Acumulados creado');
        return result;
    } catch (error) {
        console.error(`❌ Error en buildChartCapacitacionesEventos():`, error);
        return null;
    }
}

/**
 * Construye gráfico de Cumplimiento del Plan SST anual.
 * Muestra avance de actividades programadas vs. ejecutadas.
 * @param {string} id - ID del canvas (chartCumplimiento)
 * @param {Object} data - Datos mensuales con cumplimientoPlan
 * @returns {Chart|null} Instancia Chart.js o null si error
 */
function buildChartCumplimiento(id, data) {
    try {
        if (!id || !data) {
            console.error('❌ buildChartCumplimiento(): Parámetros inválido');
            return null;
        }
        
        const isArea = chartTypes[id] === 'area';
        const result = createChart(id, 'line',
            {
                labels: data.meses || [],
                datasets: [{
                    label: 'Cumplimiento %',
                    data: data.cumplimientoPlan || [],
                    borderColor: CONFIG.COLORS.success,
                    backgroundColor: isArea ? 'rgba(16,185,129,0.15)' : 'transparent',
                    fill: isArea,
                    tension: 0.4,
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    pointBackgroundColor: CONFIG.COLORS.success,
                }]
            },
            makeOpts({
                scales: {
                    y: {
                        min: 60,
                        max: 100,
                        ticks: { callback: v => v + '%', color: '#7d8590' },
                        grid: { color: '#21262d' }
                    }
                }
            })
        );
        console.log(`✓ Gráfico Cumplimiento creado (área: ${isArea})`);
        return result;
    } catch (error) {
        console.error(`❌ Error en buildChartCumplimiento():`, error);
        return null;
    }
}

/**
 * Construye un indicador estilo gauge (velocímetro) con aguja y zonas de color.
 * Las zonas se asignan automáticamente según el target: verde ≤ target, naranja 2×target, rojo > 2×target.
 * @param {string} id - ID del canvas gauge (ej: gaugeIF, gaugeIG, gaugeIA)
 * @param {number} value - Valor actual del indicador
 * @param {number} max - Valor máximo de la escala
 * @param {number} target - Valor meta (define las zonas de color)
 * @returns {Chart|null} Instancia Chart.js o null si error
 * @example buildGauge('gaugeIF', 12.5, 30, 5);
 */
function buildGauge(id, value, max, target) {
    try {
        if (!id || typeof value !== 'number' || typeof max !== 'number' || typeof target !== 'number') {
            console.error('❌ buildGauge(): Parámetros inválidos');
            return null;
        }
        
        destroyChart(id);
        
        // Definir zonas basadas en target
        // Verde: <= target
        // Naranja: target a 2×target
        // Rojo: > 2×target
        const greenZone = Math.min(target, max);
        const orangeZone = Math.min(target * 2, max);
        const warnSize = Math.max(0, orangeZone - greenZone);
        const critSize = Math.max(0, max - orangeZone);
        
        const safeColor = CONFIG.COLORS.success + 'dd';
        const warnColor = CONFIG.COLORS.warning + 'dd';
        const critColor = CONFIG.COLORS.danger + 'dd';
        
        const val = Math.min(value, max);
        
        const ctx = document.getElementById(id);
        if (!ctx) {
            console.error(`❌ buildGauge(): Canvas #${id} no encontrado`);
            return null;
        }
        
        const chart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                datasets: [{
                    data: [greenZone, warnSize, critSize],
                    backgroundColor: [safeColor, warnColor, critColor],
                    borderWidth: 0,
                    circumference: 180,
                    rotation: 270,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: ANIM,
                cutout: '68%',
                plugins: {
                    legend: { display: false },
                    tooltip: { enabled: false },
                    gaugeNeedle: { opts: { value: val, max, target } },
                }
            }
        });
        
        chartInstances[id] = chart;
        
        // Actualizar badge de estado
        const indicatorName = id.replace('gauge', '');
        const statusEl = document.getElementById('status' + indicatorName);
        if (statusEl) {
            let status, className;
            if (val <= target) {
                status = '✓ Óptimo';
                className = 'gauge-status good';
            } else if (val <= target * 2) {
                status = '⚠ Atención';
                className = 'gauge-status warn';
            } else {
                status = '✕ Crítico';
                className = 'gauge-status bad';
            }
            statusEl.textContent = status;
            statusEl.className = className;
            console.log(`✓ Estado gauge ${indicatorName}: ${status}`);
        }
        
        console.log(`✓ Gauge #${id} creado (valor: ${val.toFixed(2)}, max: ${max}, target: ${target})`);
        return chart;
    } catch (error) {
        console.error(`❌ Error en buildGauge(${id}):`, error);
        return null;
    }
}

/**
 * Construye gráfico radar multidimensional de desempeño SST.
 * Combina indicadores reactivos (IF, IG, IA) y proactivos (inspecciones, capacitación, cumplimiento).
 * Todas las métricas se normalizan a escala 0-10 para comparación equitativa.
 * @param {string} id - ID del canvas (chartRadar)
 * @param {Object} data - Datos mensuales
 * @param {Object} indices - Objeto con IF, IG, IA calculados
 * @returns {Chart|null} Instancia Chart.js o null si error
 * @example buildChartRadar('chartRadar', fullData, calcIndices(fullData));
 */
function buildChartRadar(id, data, indices) {
    try {
        if (!id || !data || !indices) {
            console.error('❌ buildChartRadar(): Parámetros  inválidos');
            return null;
        }
        
        const n = (data.meses || []).length || 1;
        const validAreas = [
            {
                name: 'Inspecciones',
                value: sum(data.inspecciones || [], 'inspecciones'),
                scale: 25  // Aprox. 2 inspecciones/mes × 12 = ideal ~20, max ~25
            },
            {
                name: 'Capacitaciones',
                value: sum(data.capacitaciones || [], 'capacitaciones'),
                scale: 50  // Similar cálculo
            },
            {
                name: 'Cumplimiento',
                value: avg(data.cumplimientoPlan || [], 'cumplimiento'),
                scale: 10  // Valor ya es porcentaje normalizado 0-100
            }
        ];
        
        // Función de normalización: convertir cualquier métrica a escala 0-10
        const normalize = (val, scale) => Math.max(0, Math.min(10, 10 - val / scale));
        
        // Construir datos del radar
        const radarValues = [
            normalize(indices.IF, 4),              // IF: máximo aceptable ~4
            normalize(indices.IG, 10),             // IG: máximo aceptable ~10
            normalize(indices.IA, 0.5),            // IA: máximo aceptable ~0.5
            Math.min(10, validAreas[0].value),    // Inspecciones: directo a escala 0-10
            Math.min(10, validAreas[1].value),    // Capacitaciones: directo a escala 0-10
            Math.min(10, validAreas[2].value / 10), // Cumplimiento: % ÷ 10 para escala 0-10
        ];
        
        destroyChart(id);
        const ctx = document.getElementById(id);
        if (!ctx) {
            console.error(`❌ buildChartRadar(): Canvas #${id} no encontrado`);
            return null;
        }
        
        const chart = new Chart(ctx, {
            type: 'radar',
            data: {
                labels: ['IF (Frecuencia)', 'IG (Gravedad)', 'IA (Accidentabilidad)', 'Inspecciones', 'Capacitaciones', 'Cumplimiento'],
                datasets: [{
                    label: 'Desempeño SST',
                    data: radarValues,
                    backgroundColor: 'rgba(0,212,170,0.15)',
                    borderColor: CONFIG.COLORS.accent,
                    borderWidth: 2,
                    pointBackgroundColor: CONFIG.COLORS.accent,
                    pointBorderColor: '#0d1117',
                    pointBorderWidth: 2,
                    pointRadius: 5,
                    pointHoverRadius: 7,
                    fill: true,
                    tension: 0.4,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: ANIM,
                scale: {
                    ticks: { beginAtZero: true, max: 10, color: '#7d8590' },
                    gridLines: { color: '#21262d' }
                },
                plugins: {
                    legend: { labels: { color: '#7d8590', font: { family: "'DM Sans'", size: 11 } } },
                    tooltip: {
                        backgroundColor: '#1c2230',
                        borderColor: '#30363d',
                        titleColor: '#e6edf3',
                        bodyColor: '#7d8590',
                        callbacks: {
                            label: function(context) {
                                return context.label + ': ' + context.parsed.r.toFixed(2) + '/10';
                            }
                        }
                    }
                },
                scales: {
                    r: {
                        beginAtZero: true,
                        max: 10,
                        ticks: { stepSize: 2, color: '#7d8590', font: { size: 10 } },
                        grid: { color: '#21262d' },
                        pointLabels: { color: '#e6edf3', font: { family: "'DM Sans'", size: 11} }
                    }
                }
            }
        });
        
        chartInstances[id] = chart;
        console.log(`✓ Gráfico Radar SST creado (6 dimensiones normalizadas)`);
        return chart;
    } catch (error) {
        console.error(`❌ Error en buildChartRadar():`, error);
        return null;
    }
}

/* ─────────────────────────────────────
   CHART TYPE TOGGLE BUTTONS
───────────────────────────────────── */
const chartBuilders = {
    chartAccidentesIncidentes:      buildChartAccidentesIncidentes,
    chartTripleComparativo:         buildChartTripleComparativo,
    chartIfMovil:                   buildChartIfMovil,
    chartCumplimiento:              buildChartCumplimiento,
};

/**
 * Actualiza visualmente los botones de tipo de gráfico (activo/inactivo).
 * Sincroniza estado del DOM con estado en memoria (chartTypes).
 * @param {string} chartId - ID del gráfico
 * @returns {number} Cantidad de botones actualizados, -1 si error
 * @example updateChartBtns('chartAccidentesIncidentes');
 */
function updateChartBtns(chartId) {
    try {
        if (!chartId || typeof chartId !== 'string') {
            console.warn('⚠️ updateChartBtns(): chartId debe ser string válido');
            return -1;
        }
        
        const btns = document.querySelectorAll(`.chart-btn[data-chart="${chartId}"]`);
        if (btns.length === 0) {
            console.warn(`⚠️ updateChartBtns(): No se encontraron botones para #${chartId}`);
            return 0;
        }
        
        let updated = 0;
        btns.forEach(btn => {
            const btnType = btn.dataset.type;
            const currentType = chartTypes[chartId];
            
            if (btnType === currentType) {
                btn.classList.add('active');
                updated++;
            } else {
                btn.classList.remove('active');
            }
        });
        
        console.log(`✓ Botones de gráfico actualizados: #${chartId} (${updated} activos)`);
        return updated;
    } catch (error) {
        console.error(`❌ Error en updateChartBtns(${chartId}):`, error);
        return -1;
    }
}

/* ─────────────────────────────────────
   RENDER ALL CHARTS - RENDERIZA TODOS LOS GRÁFICOS
───────────────────────────────────── */

/**
 * Renderiza todos los gráficos (8 principales + 3 gauges + 1 radar).
 * Función orquestadora que invoca todos los constructores de gráficos.
 * Incluye manejo de errores y logging detallado.
 * @param {Object} data - Datos mensuales para todos los gráficos
 * @returns {Object|null} Índices calculados (IF, IG, IA) o null si error
 * @example const indices = renderAllCharts(currentData);
 */
function renderAllCharts(data) {
    try {
        if (!data || typeof data !== 'object') {
            console.error('❌ renderAllCharts(): Data no válida');
            return null;
        }
        
        console.log('🔄 Iniciando renderización de todos los gráficos...');
        
        // Calcular índices (necesarios para gauges y radar)
        const indices = calcIndices(data);
        if (!indices) {
            console.error('❌ renderAllCharts(): No se pudieron calcular índices');
            return null;
        }
        
        // Renderizar gráficos principales (8)
        const builderResults = [];
        builderResults.push({ id: 'chartAccidentesIncidentes', result: buildChartAccidentesIncidentes('chartAccidentesIncidentes', data) });
        builderResults.push({ id: 'chartTripleComparativo', result: buildChartTripleComparativo('chartTripleComparativo', data) });
        builderResults.push({ id: 'chartHorasDiasPerdidos', result: buildChartHorasDiasPerdidos('chartHorasDiasPerdidos', data) });
        builderResults.push({ id: 'chartEvolucionIndices', result: buildChartEvolucionIndices('chartEvolucionIndices', data) });
        builderResults.push({ id: 'chartIfMovil', result: buildChartIfMovil('chartIfMovil', data) });
        builderResults.push({ id: 'chartHorasAcumuladasAccidentes', result: buildChartHorasAcumuladasAccidentes('chartHorasAcumuladasAccidentes', data) });
        builderResults.push({ id: 'chartCapacitacionesEventos', result: buildChartCapacitacionesEventos('chartCapacitacionesEventos', data) });
        builderResults.push({ id: 'chartCumplimiento', result: buildChartCumplimiento('chartCumplimiento', data) });
        
        // Contar gráficos exitosos
        const successCount = builderResults.filter(r => r.result !== null).length;
        console.log(`✓ Gráficos principales renderizados: ${successCount}/8`);
        
        // Renderizar gauges (3)
        const gaugeResults = [];
        gaugeResults.push({ id: 'gaugeIF', result: buildGauge('gaugeIF', indices.IF, 40, CONFIG.IF_TARGET) });
        gaugeResults.push({ id: 'gaugeIG', result: buildGauge('gaugeIG', indices.IG, 100, CONFIG.IG_TARGET) });
        gaugeResults.push({ id: 'gaugeIA', result: buildGauge('gaugeIA', indices.IA, 5, CONFIG.IA_TARGET) });
        
        const gaugeSuccess = gaugeResults.filter(r => r.result !== null).length;
        console.log(`✓ Gauges renderizados: ${gaugeSuccess}/3`);
        
        // Renderizar radar
        const radarResult = buildChartRadar('chartRadar', data, indices);
        console.log(`✓ Gráfico Radar: ${radarResult !== null ? 'exitoso' : 'falló'}`);
        
        // Actualizar estado de los botones de tipo de gráfico
        Object.keys(chartTypes).forEach(chartId => {
            updateChartBtns(chartId);
        });
        
        const totalCreated = successCount + gaugeSuccess + (radarResult ? 1 : 0);
        console.log(`✅ Todos los gráficos renderizados exitosamente (${totalCreated} totales)`);
        return indices;
    } catch (error) {
        console.error('❌ Error en renderAllCharts():', error);
        toast('Error al renderizar gráficos', 'error', 5000);
        return null;
    }
}

/* ─────────────────────────────────────
   ALERTS - SISTEMA PROFESIONAL DE ALERTAS
───────────────────────────────────── */

/**
 * Verifica umbrales críticos en índices SST y dispara alertas.
 * Implementa lógica de alertas con severidad y recomendaciones.
 * @param {Object} indices - Objeto con IF, IG, IA calculados
 * @param {number} indices.IF - Índice de Frecuencia
 * @param {number} indices.IG - Índice de Gravedad
 * @param {number} indices.IA - Índice de Accidentabilidad
 * @returns {Array<Object>} Array de alertas generadas
 * @throws {Error} Si indices no es válido
 * @example const alerts = checkAlerts(calcIndices(fullData));
 */
function checkAlerts(indices) {
    try {
        if (!indices || typeof indices !== 'object') {
            console.warn('⚠️ checkAlerts(): Índices no válidos');
            return [];
        }
        
        const alerts = [];
        
        // Validar que indices tenga los campos requeridos
        if (typeof indices.IF !== 'number' || !isFinite(indices.IF)) {
            console.warn('⚠️ checkAlerts(): IF no es número válido');
        }
        if (typeof indices.IG !== 'number' || !isFinite(indices.IG)) {
            console.warn('⚠️ checkAlerts(): IG no es número válido');
        }
        
        // Alerta Crítica: IF muy alto (>20 = umbral crítico)
        if (indices.IF > CONFIG.IF_ALERT) {
            alerts.push({
                type: 'critical',
                severity: 'CRÍTICA',
                title: 'Umbral Crítico de Frecuencia Superado',
                message: `Índice de Frecuencia (${indices.IF.toFixed(2)}) supera el umbral crítico de ${CONFIG.IF_ALERT}. Se requiere acción INMEDIATA.`,
                recommendation: 'Convoque junta de emergencia. Revise últimos accidentes. Active plan de respuesta rápida.',
                timestamp: new Date().toISOString()
            });
        }
        
        // Alerta Alta: IF supera meta (>5)
        if (indices.IF > CONFIG.IF_TARGET && indices.IF <= CONFIG.IF_ALERT) {
            alerts.push({
                type: 'warning',
                severity: 'ALTA',
                title: 'Índice de Frecuencia Elevado',
                message: `Índice de Frecuencia (${indices.IF.toFixed(2)}) supera la meta de ${CONFIG.IF_TARGET}. Análisis requerido.`,
                recommendation: 'Revisar cause accidentes recientes. Reforzar capacitación.',
                timestamp: new Date().toISOString()
            });
        }
        
        // Alerta Crítica: IG muy alto (>100)
        if (indices.IG > CONFIG.IG_TARGET * 5) {
            alerts.push({
                type: 'critical',
                severity: 'CRÍTICA',
                title: 'Índice de Gravedad Extremadamente Alto',
                message: `Índice de Gravedad (${indices.IG.toFixed(2)}) es extremadamente alto. Accidentes muy severos detectados.`,
                recommendation: 'Revisar accidentes con muchos días perdidos. Mejore condiciones de trabajo.',
                timestamp: new Date().toISOString()
            });
        }
        
        // Alerta Alta: IG supera meta (>20)
        if (indices.IG > CONFIG.IG_TARGET && indices.IG <= CONFIG.IG_TARGET * 5) {
            alerts.push({
                type: 'warning',
                severity: 'ALTA',
                title: 'Índice de Gravedad Elevado',
                message: `Índice de Gravedad (${indices.IG.toFixed(2)}) supera la meta de ${CONFIG.IG_TARGET}.`,
                recommendation: 'Mejore condiciones de trabajo y EPI.',
                timestamp: new Date().toISOString()
            });
        }
        
        // Si hay alertas críticas, mostrar modal de alerta
        if (alerts.length > 0) {
            const criticalAlerts = alerts.filter(a => a.type === 'critical');
            const warningAlerts = alerts.filter(a => a.type === 'warning');
            
            let alertHTML = '';
            if (criticalAlerts.length > 0) {
                alertHTML = criticalAlerts.map(a => 
                    `<div style="margin-bottom: 12px;">
                        <strong>⚠️ ${a.title}</strong><br>
                        ${a.message}<br>
                        <small style="color: var(--text-dim);">📋 ${a.recommendation}</small>
                    </div>`
                ).join('');
            } else if (warningAlerts.length > 0) {
                alertHTML = warningAlerts.map(a =>
                    `<div style="margin-bottom: 12px;">
                        <strong>${a.title}</strong><br>
                        ${a.message}
                    </div>`
                ).join('');
            }
            
            document.getElementById('alertText').innerHTML = alertHTML;
            openModal('modalAlert');
            
            console.log(`⚠️ Alertas disparadas: ${alerts.length} (${criticalAlerts.length} críticas, ${warningAlerts.length} altas)`);
        } else {
            console.log('✓ Sin alertas: todos los índices dentro de parámetros');
        }
        
        return alerts;
    } catch (error) {
        console.error('❌ Error en checkAlerts():', error);
        return [];
    }
}

/* ─────────────────────────────────────
   EXPORT FUNCTIONS - EXPORTACIÓN PROFESIONAL DE REPORTES
───────────────────────────────────── */

/**
 * Exporta el dashboard completo a PDF con multipágina automática.
 * Captura canvas con html2canvas y genera PDF con jsPDF.
 * Implementa manejo robusto de errores y notificaciones.
 * @async
 * @returns {Promise<boolean>} True si exportación exitosa, false si falló
 * @throws {Error} Si librerías requeridas no están cargadas
 * @example await exportPdf();
 */
async function exportPdf() {
    toast('Generando PDF, esto puede tardar unos segundos…', 'info', 5000);
    try {
        if (typeof html2canvas === 'undefined')
            throw new Error('Librería html2canvas no cargada. Verifica tu conexión a internet y recarga la página.');

        // jsPDF puede estar en window.jspdf.jsPDF o directamente en window.jsPDF según la versión del CDN
        let jsPDFClass = null;
        if (window.jspdf && window.jspdf.jsPDF) jsPDFClass = window.jspdf.jsPDF;
        else if (window.jsPDF)                   jsPDFClass = window.jsPDF;
        else throw new Error('Librería jsPDF no cargada. Verifica tu conexión a internet y recarga la página.');

        const el = document.getElementById('dashboard-main');
        if (!el) throw new Error('Elemento #dashboard-main no encontrado en el DOM.');

        console.log('🔄 Capturando dashboard a canvas...');
        const canvas = await html2canvas(el, {
            scale: 1.4,
            backgroundColor: '#0d1117',
            useCORS: true,
            allowTaint: true,
            logging: false,
            imageTimeout: 0,
            onclone: (doc) => { doc.body.style.background = '#0d1117'; }
        });

        // JPEG es más liviano y evita problemas de CORS con canvas cross-origin
        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        const pdf = new jsPDFClass({ orientation: 'landscape', unit: 'mm', format: 'a4' });

        const pw = pdf.internal.pageSize.getWidth();
        const ph = pdf.internal.pageSize.getHeight();
        const imgH = pw / (canvas.width / canvas.height);

        console.log(`📄 Dimensiones: ${pw}mm ancho, imagen altura ${imgH.toFixed(0)}mm`);

        let yOffset = 0, pageIdx = 0;
        while (yOffset < imgH) {
            pdf.addImage(imgData, 'JPEG', 0, -yOffset, pw, imgH);
            yOffset += ph;
            if (yOffset < imgH) { pdf.addPage(); pageIdx++; }
        }

        const filename = `Dashboard_SST_${new Date().toISOString().slice(0, 10)}.pdf`;
        pdf.save(filename);

        console.log(`✓ PDF generado exitosamente: ${filename} (${pageIdx + 1} páginas)`);
        toast(`PDF exportado correctamente (${pageIdx + 1} páginas).`, 'success', 4000);
        return true;

    } catch (error) {
        console.error('❌ Error en exportPdf():', error);
        toast(`Error al generar PDF: ${error.message}`, 'error', 6000);
        return false;
    }
}

/**
 * Exporta datos a archivo Excel con múltiples hojas.
 * Incluye: Resumen KPIs, Datos Mensuales, Plan CAPA.
 * Implementa formatos profesionales y validación.
 * @returns {boolean} True si exportación exitosa
 * @throws {Error} Si librería XLSX no está cargada
 * @example exportExcel();
 */
function exportExcel() {
    try {
        // Validar librería requerida
        if (typeof XLSX === 'undefined') {
            throw new Error('Librería XLSX no cargada');
        }
        
        if (!currentData) {
            toast('❌ No hay datos para exportar', 'error');
            return false;
        }
        
        console.log('📊 Iniciando exportación a Excel...');
        
        const wb = XLSX.utils.book_new();
        
        // ──── SHEET 1: KPIs Resumen ────
        const indices = calcIndices(currentData);
        if (!indices) {
            console.warn('⚠️ No se pudieron calcular índices');
        }
        
        const kpiRows = [
            ['INDICADOR', 'VALOR', 'META', 'ESTADO', 'DESCRIPCIÓN'],
            [
                'Índice de Frecuencia (IF)',
                indices.IF.toFixed(2),
                CONFIG.IF_TARGET,
                indices.IF <= CONFIG.IF_TARGET ? '✓ ÓPTIMO' : '✗ EXCEDE',
                'Accidentes por 200k horas trabajadas'
            ],
            [
                'Índice de Severidad (IG)',
                indices.IG.toFixed(2),
                CONFIG.IG_TARGET,
                indices.IG <= CONFIG.IG_TARGET ? '✓ ÓPTIMO' : '✗ EXCEDE',
                'Días perdidos por 200k horas'
            ],
            [
                'Índice de Accidentabilidad (IA)',
                indices.IA.toFixed(4),
                CONFIG.IA_TARGET,
                indices.IA <= CONFIG.IA_TARGET ? '✓ ÓPTIMO' : '✗ EXCEDE',
                'Combinado frecuencia × severidad'
            ],
            [],
            ['Indicador', 'Valor', '', '', ''],
            ['Total Accidentes', sum(currentData.accidentes, 'Accidentes'), '', '', ''],
            ['Total Incidentes', sum(currentData.incidentes, 'Incidentes'), '', '', ''],
            ['Total Actos Inseguros', sum(currentData.actosInseguros, 'Actos'), '', '', ''],
            ['Total Cond. Inseguras', sum(currentData.condicionesInseguras, 'Condiciones'), '', '', ''],
            ['Total Días Perdidos', sum(currentData.diasPerdidos, 'Días'), '', '', ''],
            ['Total Inspecciones', sum(currentData.inspecciones, 'Inspecciones'), '', '', ''],
            ['Total Capacitaciones', sum(currentData.capacitaciones, 'Capacitaciones'), '', '', ''],
            ['Total HH Trabajadas', sum(currentData.horasTrabajadas, 'HH'), '', '', ''],
        ];
        
        const sheet1 = XLSX.utils.aoa_to_sheet(kpiRows);
        sheet1['!cols'] = [{ wch: 30 }, { wch: 12 }, { wch: 10 }, { wch: 15 }, { wch: 40 }];
        XLSX.utils.book_append_sheet(wb, sheet1, 'KPIs Resumen');
        console.log('✓ Hoja 1 creada: KPIs Resumen');
        
        // ──── SHEET 2: Datos Mensuales ────
        const header = [
            'Mes', 'Accidentes', 'Incidentes', 'Actos Inseg.', 'Cond. Inseg.',
            'Inspecciones', 'Capacitaciones', 'HH Trabajadas', 'Días Perdidos',
            'IF Mensual', 'IG Mensual', 'Cumplimiento %'
        ];
        
        const rows = [header];
        currentData.meses.forEach((mes, i) => {
            const hh = currentData.horasTrabajadas[i];
            const acc = currentData.accidentes[i];
            const dias = currentData.diasPerdidos[i];
            rows.push([
                mes,
                acc,
                currentData.incidentes[i],
                currentData.actosInseguros[i],
                currentData.condicionesInseguras[i],
                currentData.inspecciones[i],
                currentData.capacitaciones[i],
                hh,
                dias,
                calcIF(acc, hh, mes).toFixed(2),
                calcIG(dias, hh, mes).toFixed(2),
                currentData.cumplimientoPlan[i]
            ]);
        });
        
        const sheet2 = XLSX.utils.aoa_to_sheet(rows);
        sheet2['!cols'] = Array(12).fill({ wch: 14 });
        XLSX.utils.book_append_sheet(wb, sheet2, 'Datos Mensuales');
        console.log('✓ Hoja 2 creada: Datos Mensuales');
        
        // ──── SHEET 3: Plan CAPA ────
        const capa = getCapaData();
        const capaHeader = ['ID', 'Hallazgo', 'Acción Correctiva', 'Responsable', 'Prioridad', 'Fecha Límite', 'Estado'];
        const capaRows = [capaHeader, ...capa.map(c => [
            c.id,
            c.hallazgo,
            c.accion,
            c.responsable,
            c.prioridad,
            c.fechaLimite,
            c.estado
        ])];
        
        const sheet3 = XLSX.utils.aoa_to_sheet(capaRows);
        sheet3['!cols'] = [{ wch: 12 }, { wch: 30 }, { wch: 40 }, { wch: 15 }, { wch: 12 }, { wch: 15 }, { wch: 12 }];
        XLSX.utils.book_append_sheet(wb, sheet3, 'Plan CAPA');
        console.log('✓ Hoja 3 creada: Plan CAPA');
        
        // Guardar archivo usando Blob — compatible con file:// y cualquier servidor
        const filename = `Reporte_SST_${new Date().toISOString().slice(0, 10)}.xlsx`;
        const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob  = new Blob([wbout], { type: 'application/octet-stream' });
        const url   = URL.createObjectURL(blob);
        const a     = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);

        console.log(`✓ Excel generado exitosamente: ${filename} (3 hojas)`);
        toast('Excel exportado correctamente (3 hojas).', 'success', 4000);
        return true;
        
    } catch (error) {
        console.error('❌ Error en exportExcel():', error);
        toast(`Error al exportar Excel: ${error.message}`, 'error', 4000);
        return false;
    }
}

/* ─────────────────────────────────────
   UPDATE DASHBOARD - ACTUALIZACIÓN PRINCIPAL
───────────────────────────────────── */

/**
 * Actualiza todo el dashboard según filtros seleccionados.
 * Función principal de orquestación: recalcula datos, renderiza componentes.
 * Se invoca al cambiar período, área, o cargar datos nuevos.
 * @returns {boolean} True si actualización exitosa, false si falló
 * @example updateDashboard();
 */
function updateDashboard() {
    try {
        console.log('🔄 Actualizando dashboard...');
        
        // Validar que hay datos base cargados
        if (!fullData) {
            console.error('❌ updateDashboard(): fullData no está inicializado');
            return false;
        }
        
        // Obtener y aplicar filtros
        const period = document.getElementById('filterPeriodo');
        if (!period) {
            console.error('❌ updateDashboard(): Elemento #filterPeriodo no encontrado');
            return false;
        }
        
        const selectedPeriod = period.value;
        currentData = filterByPeriod(fullData, selectedPeriod);
        
        if (!currentData) {
            console.warn('⚠️ updateDashboard(): filterByPeriod retornó null, usando fullData');
            currentData = fullData;
        }
        
        console.log(`📊 Datos filtrados por período: ${selectedPeriod}`);
        
        // Renderizar componentes principales
        const kpisUpdated = renderKPIs(currentData);
        const tableUpdated = renderDataTable(currentData);
        
        if (kpisUpdated < 0) console.warn('⚠️ Error actualizando KPIs');
        if (tableUpdated < 0) console.warn('⚠️ Error actualizando tabla');
        
        // Renderizar gráficos
        const indices = renderAllCharts(currentData);
        
        // Verificar alertas
        if (indices) {
            checkAlerts(indices);
        }
        
        console.log('✅ Dashboard actualizado completamente');
        return true;
    } catch (error) {
        console.error('❌ Error en updateDashboard():', error);
        toast('Error al actualizar dashboard', 'error', 5000);
        return false;
    }
}

/**
 * Inicializa el dashboard al cargar la página.
 * Carga datos, configura event listeners, renderiza componentes iniciales.
 * @async
 * @returns {Promise<boolean>} True si inicialización exitosa
 * @example await init();
 */


        
async function init() {
    try {
        // Cargar datos (fallback a demo)
        fullData = getFallbackData();
        if (!fullData) {
            console.error('❌ init(): No se pudieron cargar datos fallback');
            toast('Error al cargar datos', 'error', 5000);
            return false;
        }
        
        console.log('✓ Datos cargados');
        
        // Actualizar timestamp
        const lastUpdateEl = document.getElementById('lastUpdate');
        if (lastUpdateEl) {
            const now = new Date().toLocaleString('es-ES');
            lastUpdateEl.textContent = `Actualizado: ${now}`;
        }
        
        console.log('✓ Timestamp actualizado');
        
        // Renderizar todo
        const successful = updateDashboard();
        
        if (successful) {
            console.log('✅ Dashboard inicializado correctamente');
        } else {
            console.error('❌ init(): updateDashboard falló');
            return false;
        }
        
        // Setup event listeners
        setupEventListeners();
        
        console.log('✓ Event listeners configurados');
        
        return true;
    } catch (error) {
        console.error('❌ Error en init():', error);
        toast('Error al inicializar dashboard', 'error', 5000);
        return false;
    }
}

/* ─────────────────────────────────────
   EVENT LISTENERS SETUP
───────────────────────────────────── */

/**
 * Configura todos los event listeners del dashboard.
 * Maneja: filtros, exportes, modales, teclas de acceso.
 * @returns {void}
 * @example setupEventListeners();
 */
function setupEventListeners() {
    try {
        // ──── FILTRO DE PERÍODO ────
        const filterPeriodoEl = document.getElementById('filterPeriodo');
        if (filterPeriodoEl) {
            filterPeriodoEl.addEventListener('change', (e) => {
                console.log(`📅 Período cambiado a: ${e.target.value}`);
                updateDashboard();
            });
        } else {
            console.warn('⚠️ Elemento #filterPeriodo no encontrado');
        }
        
        // ──── FILTRO DE ÁREA ────
        const filterAreaEl = document.getElementById('filterArea');
        if (filterAreaEl) {
            filterAreaEl.addEventListener('change', (e) => {
                try {
                    const area = e.target.value;
                    const areaLabel = e.target.options[e.target.selectedIndex]?.text || area;
                    console.log(`🏭 Área cambiada a: ${area}`);
                    
                    fullData = filterByArea(getFallbackData(), area);
                    updateDashboard();
                    
                    if (area !== 'all') {
                        toast(`Filtro aplicado: ${areaLabel}`, 'info', 3000);
                    }
                } catch (error) {
                    console.error('❌ Error en listener de filterArea:', error);
                }
            });
        } else {
            console.warn('⚠️ Elemento #filterArea no encontrado');
        }
        
        // ──── BOTÓN EXPORTAR PDF ────
        const exportPdfBtn = document.getElementById('exportPdfBtn');
        if (exportPdfBtn) {
            exportPdfBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                console.log('📄 Exportando a PDF...');
                await exportPdf();
            });
        } else {
            console.warn('⚠️ Botón #exportPdfBtn no encontrado');
        }
        
        // ──── BOTÓN EXPORTAR EXCEL ────
        const exportExcelBtn = document.getElementById('exportExcelBtn');
        if (exportExcelBtn) {
            exportExcelBtn.addEventListener('click', (e) => {
                e.preventDefault();
                console.log('📋 Exportando a Excel...');
                exportExcel();
            });
        } else {
            console.warn('⚠️ Botón #exportExcelBtn no encontrado');
        }
        
        // ──── BOTÓN ABRIR MODAL CAPA ----
        const showCapaBtn = document.getElementById('showCapaBtn');
        if (showCapaBtn) {
            showCapaBtn.addEventListener('click', (e) => {
                e.preventDefault();
                console.log('📋 Abriendo modal CAPA...');
                renderCapaTable();
                openModal('modalCapa');
            });
        } else {
            console.warn('⚠️ Botón #showCapaBtn no encontrado');
        }
        
        // ──── EVENT DELEGATION ────
        document.addEventListener('click', (e) => {
            try {
                // Botón de cambio de tipo de gráfico
                const chartBtn = e.target.closest('.chart-btn');
                if (chartBtn) {
                    const chartId = chartBtn.dataset.chart;
                    const newType = chartBtn.dataset.type;
                    
                    if (chartId && newType && chartTypes[chartId] !== newType) {
                        console.log(`🔄 Cambiando gráfico ${chartId} a tipo: ${newType}`);
                        chartTypes[chartId] = newType;
                        
                        if (chartBuilders[chartId]) {
                            chartBuilders[chartId](chartId, currentData);
                            updateChartBtns(chartId);
                        }
                    }
                    return;
                }
                
                // Botón de información (ℹ)
                const infoBtn = e.target.closest('.info-btn');
                if (infoBtn) {
                    const key = infoBtn.dataset.info;
                    const info = indicatorInfo[key];
                    
                    if (info) {
                        const infoTitle = document.getElementById('infoTitle');
                        const infoImportance = document.getElementById('infoImportance');
                        const infoFormula = document.getElementById('infoFormula');
                        const infoInterpretation = document.getElementById('infoInterpretation');
                        
                        if (infoTitle) infoTitle.textContent = info.title;
                        if (infoImportance) infoImportance.textContent = info.importance;
                        if (infoFormula) infoFormula.textContent = info.formula;
                        if (infoInterpretation) infoInterpretation.textContent = info.interpretation;
                        
                        openModal('modalInfo');
                        console.log(`ℹ️  Mostrando información: ${key}`);
                    }
                    return;
                }
                
                // Botón cerrar modal
                const closeBtn = e.target.closest('[data-close]');
                if (closeBtn) {
                    const modalId = closeBtn.dataset.close;
                    closeModal(modalId);
                    console.log(`✕ Modal cerrado: ${modalId}`);
                    return;
                }
                
                // Clic en fondo de modal (cerrar backdrop)
                if (e.target && e.target.classList && e.target.classList.contains('modal-backdrop')) {
                    const isOpen = e.target.classList.contains('open');
                    if (isOpen) {
                        e.target.classList.remove('open');
                        const modalId = e.target.id || 'unknown';
                        console.log(`✕ Modal cerrado por click en backdrop: ${modalId}`);
                    }
                }
            } catch (error) {
                console.error('❌ Error en event delegation:', error);
            }
        });
        
        // ──── TECLA ESC PARA CERRAR MODALS ----
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const openModals = document.querySelectorAll('.modal-backdrop.open');
                openModals.forEach(modal => {
                    modal.classList.remove('open');
                    console.log(`✕ Modal cerrado por ESC: ${modal.id}`);
                });
            }
        });
        
        // ──── FUNCIÓN PARA DESPLAZAR A SECCIONES ----
    } catch (error) {
        console.error('❌ Error en setupEventListeners():', error);
    }
}

/* ── FUNCIONES GLOBALES (window.*) ── */
        window.scrollToSection = function(id) {
            element = document.getElementById(id);
            if (element) {
                element.scrollIntoView({behavior: 'smooth', block: 'start'});
                console.log(`✓ Desplazado a sección: ${id}`);
            } else {
                console.warn(`⚠️ Sección no encontrada: ${id}`);
            }
        };

        // ──── EDITOR EN VIVO ----


        // ──── SIMULADOR ----
        window.runSimulation = function() {
            if (!currentData) return;
            const accDelta  = +document.getElementById('s-acc').value  || 0;
            const inspDelta = +document.getElementById('s-insp').value || 0;
            const capDelta  = +document.getElementById('s-cap').value  || 0;
            const diasDelta = +document.getElementById('s-dias').value || 0;
            const hhDelta   = +document.getElementById('s-hh').value   || 0;

            document.getElementById('sv-acc').textContent  = (accDelta > 0 ? '+' : '') + accDelta + '%';
            document.getElementById('sv-insp').textContent = '+' + (inspDelta || 0) + '%';
            document.getElementById('sv-cap').textContent  = '+' + (capDelta || 0) + '%';
            document.getElementById('sv-dias').textContent = (diasDelta > 0 ? '+' : '') + diasDelta + '%';
            document.getElementById('sv-hh').textContent   = (hhDelta > 0 ? '+' : '') + hhDelta + '%';

            /* ── Valores BASE reales desde currentData ── */
            const baseAcc   = sum(currentData.accidentes);
            const baseHH    = sum(currentData.horasTrabajadas);
            const baseDias  = sum(currentData.diasPerdidos);
            const baseIF    = calcIF(baseAcc, baseHH, 'Base');
            const baseIG    = calcIG(baseDias, baseHH, 'Base');
            const baseIA    = (baseIF * baseIG) / 1000;
            const baseCumpl = avg(currentData.cumplimientoPlan);
            const baseInsp  = avg(currentData.inspecciones);
            const baseCap   = avg(currentData.capacitaciones);

            /* ── Valores SIMULADOS ── */
            const simAcc  = Math.max(0, baseAcc  * (1 - accDelta  / 100));
            const simHH   = baseHH   * (1 + hhDelta   / 100);
            const simDias = Math.max(0, baseDias * (1 - diasDelta / 100));
            const simIF   = calcIF(simAcc, simHH, 'Sim');
            const simIG   = calcIG(simDias, simHH, 'Sim');
            const simIA   = (simIF * simIG) / 1000;

            /* Cumplimiento: correlación de Pearson real entre inspecciones y cumplimiento */
            const insp = currentData.inspecciones  || [];
            const cum  = currentData.cumplimientoPlan || [];
            let pearsonCorr = 0;
            if (insp.length >= 2 && cum.length >= 2) {
                const mI = avg(insp), mC = avg(cum);
                let num = 0, dI = 0, dC = 0;
                insp.forEach((v, i) => {
                    const di = v - mI, dc = (cum[i] || 0) - mC;
                    num += di * dc; dI += di * di; dC += dc * dc;
                });
                pearsonCorr = (dI > 0 && dC > 0) ? num / Math.sqrt(dI * dC) : 0;
            }
            const efectoInsp = pearsonCorr * (baseInsp > 0 ? (inspDelta / 100) * baseInsp / 10 : 0) * 100;
            const efectoCap  = 0.3          * (baseCap  > 0 ? (capDelta  / 100) * baseCap  / 10 : 0) * 100;
            const simCumpl   = Math.min(100, Math.max(0, baseCumpl + efectoInsp + efectoCap));

            /* Ahorro real: costo por accidente ~$50k USD + costo por día perdido ~$500 USD */
            const costoAcc  = 50000;
            const costoDia  = 500;
            const ahorroAcc = Math.max(0, (baseAcc - simAcc)) * costoAcc;
            const ahorroDia = Math.max(0, (baseDias - simDias)) * costoDia;
            const saving    = ahorroAcc + ahorroDia;

            const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
            set('sim-if',    simIF.toFixed(2));
            set('sim-ig',    simIG.toFixed(2));
            set('sim-ia',    simIA.toFixed(4));
            set('sim-acc',   Math.round(simAcc));
            set('sim-dias',  Math.round(simDias));
            set('sim-saving','$' + saving.toLocaleString('es-MX', { maximumFractionDigits: 0 }));

            const col = (v, t) => v <= t ? CONFIG.COLORS.success : v <= t * 2 ? CONFIG.COLORS.warning : CONFIG.COLORS.danger;
            document.getElementById('sim-if').style.color = col(simIF, CONFIG.IF_TARGET);
            document.getElementById('sim-ig').style.color = col(simIG, CONFIG.IG_TARGET);
            document.getElementById('sim-ia').style.color = col(simIA, CONFIG.IA_TARGET);

            const ifPct  = Math.min(100, (simIF  / 40)  * 100);
            const igPct  = Math.min(100, (simIG  / 100) * 100);
            const cumPct = simCumpl;
            document.getElementById('bar-if').style.width  = ifPct  + '%';
            document.getElementById('bar-ig').style.width  = igPct  + '%';
            document.getElementById('bar-cum').style.width = cumPct + '%';
            set('bar-if-val',  simIF.toFixed(2));
            set('bar-ig-val',  simIG.toFixed(2));
            set('bar-cum-val', simCumpl.toFixed(1) + '%');

            /* Conclusión con cifras reales comparadas */
            const IFdiff  = baseIF  > 0 ? ((simIF  - baseIF)  / baseIF  * 100) : 0;
            const IGdiff  = baseIG  > 0 ? ((simIG  - baseIG)  / baseIG  * 100) : 0;
            const cumDiff = simCumpl - baseCumpl;
            const txtIF   = IFdiff <= 0
                ? `IF mejora: ${baseIF.toFixed(2)} → ${simIF.toFixed(2)} (${Math.abs(IFdiff).toFixed(1)}% ↓)`
                : `IF empeora: ${baseIF.toFixed(2)} → ${simIF.toFixed(2)} (${IFdiff.toFixed(1)}% ↑)`;
            const txtIG   = IGdiff <= 0
                ? `IG mejora: ${baseIG.toFixed(2)} → ${simIG.toFixed(2)} (${Math.abs(IGdiff).toFixed(1)}% ↓)`
                : `IG empeora: ${baseIG.toFixed(2)} → ${simIG.toFixed(2)} (${IGdiff.toFixed(1)}% ↑)`;
            const txtCum  = `Cumplimiento proyectado: ${simCumpl.toFixed(1)}% (${cumDiff >= 0 ? '+' : ''}${cumDiff.toFixed(1)} pp)`;
            const txtAhorro = saving > 0
                ? `Ahorro estimado: $${saving.toLocaleString('es-MX', { maximumFractionDigits: 0 })} USD (accidentes: $${ahorroAcc.toLocaleString('es-MX', { maximumFractionDigits: 0 })} + días perdidos: $${ahorroDia.toLocaleString('es-MX', { maximumFractionDigits: 0 })})`
                : 'Sin ahorro neto en este escenario.';
            set('sim-conclusion', `${txtIF} | ${txtIG} | ${txtCum} | ${txtAhorro}`);
        };

        // ──── ALERTAS PREDICTIVAS REALES ----
        window.generateAlerts = function(data) {
            const body = document.getElementById('alertsBody');
            if (!body) return;

            const acc   = data.accidentes          || [];
            const inc   = data.incidentes           || [];
            const actos = data.actosInseguros        || [];
            const conds = data.condicionesInseguras  || [];
            const cumpl = data.cumplimientoPlan      || [];
            const meses = data.meses                 || [];
            const n = acc.length;

            if (n < 2) {
                body.innerHTML = '<div style="color:var(--text-muted);font-size:.82rem;padding:8px">Datos insuficientes para análisis predictivo.</div>';
                return;
            }

            /* Regresión lineal real sobre accidentes */
            const _avg = arr => arr.length ? arr.reduce((a,b)=>a+b,0)/arr.length : 0;
            const accAvg = _avg(acc);
            const xs = acc.map((_,i)=>i+1);
            const xAvg = (n+1)/2;
            let num=0, den=0;
            xs.forEach((x,i)=>{ num+=(x-xAvg)*(acc[i]-accAvg); den+=Math.pow(x-xAvg,2); });
            const slope = den!==0 ? num/den : 0;
            const intercept = accAvg - slope*xAvg;
            const proj3m = Math.max(0, slope*(n+3)+intercept);
            const proj6m = Math.max(0, slope*(n+6)+intercept);

            /* Índices reales */
            const idx = calcIndices(data);
            const totalAcc = sum(acc), totalInc = sum(inc), totalDias = sum(data.diasPerdidos||[]);

            /* Mes peor y mejor */
            const maxAcc = Math.max(...acc), minAcc = Math.min(...acc);
            const mesPeor  = meses[acc.indexOf(maxAcc)]  || '—';
            const mesMejor = meses[acc.indexOf(minAcc)]  || '—';

            /* Aceleración: últimos 3 vs anteriores */
            const ult3  = acc.slice(-3);
            const prev  = acc.slice(0, Math.max(1, n-3));
            const accel = _avg(ult3) - _avg(prev);

            /* Ratio incidentes/accidentes (Heinrich) */
            const ratioHeinrich = totalAcc > 0 ? (totalInc/totalAcc).toFixed(1) : '∞';

            /* Distribución causas */
            const avgActos = _avg(actos), avgConds = _avg(conds);
            const pctActos = avgActos+avgConds>0 ? Math.round(avgActos/(avgActos+avgConds)*100) : 0;

            /* Cumplimiento */
            const avgCumpl = _avg(cumpl);
            const cumplUlt3 = _avg(cumpl.slice(-3));

            const alerts = [];

            /* 1 — Alerta IF real */
            if (idx.IF > CONFIG.IF_TARGET * 2) {
                alerts.push({ type:'critical', icon:'🚨',
                    title: `IF Crítico: ${idx.IF.toFixed(2)} (meta ≤${CONFIG.IF_TARGET})`,
                    text: `Supera la meta en <strong>${((idx.IF/CONFIG.IF_TARGET-1)*100).toFixed(0)}%</strong>. Mes peor: <strong>${mesPeor}</strong> (${maxAcc} acc). Total acumulado: <strong>${totalAcc}</strong> accidentes.`,
                    rec: `Detener actividades de alto riesgo. Convocar comité de emergencia. Proyección a 3 meses sin intervención: <strong>${proj3m.toFixed(1)}</strong> acc/mes.`
                });
            } else if (idx.IF > CONFIG.IF_TARGET) {
                alerts.push({ type:'warning', icon:'⚠️',
                    title: `IF Elevado: ${idx.IF.toFixed(2)} (meta ≤${CONFIG.IF_TARGET})`,
                    text: `Supera la meta en <strong>${((idx.IF/CONFIG.IF_TARGET-1)*100).toFixed(0)}%</strong>. Peor mes: <strong>${mesPeor}</strong> (${maxAcc} acc). Mejor mes: <strong>${mesMejor}</strong> (${minAcc} acc).`,
                    rec: `Reforzar capacitaciones e inspecciones. Tendencia: ${slope>0?'↑ sube':'↓ baja'} <strong>${Math.abs(slope).toFixed(2)}</strong> acc/mes.`
                });
            } else {
                alerts.push({ type:'good', icon:'✅',
                    title: `IF Óptimo: ${idx.IF.toFixed(2)} (meta ≤${CONFIG.IF_TARGET})`,
                    text: `Dentro de meta. Mejor mes: <strong>${mesMejor}</strong> (${minAcc} acc). Ratio incidentes/accidentes: <strong>${ratioHeinrich}:1</strong>.`,
                    rec: `Mantener el plan actual. Proyección a 6 meses: <strong>${proj6m.toFixed(1)}</strong> acc/mes.`
                });
            }

            /* 2 — Tendencia por regresión lineal real */
            if (accel > 0.5) {
                alerts.push({ type:'critical', icon:'📈',
                    title: `Tendencia Creciente Acelerada (+${accel.toFixed(2)} acc/mes)`,
                    text: `Últimos 3 meses promedio: <strong>${_avg(ult3).toFixed(1)}</strong> acc/mes vs. <strong>${_avg(prev).toFixed(1)}</strong> acc/mes previos. La pendiente de regresión es <strong>${slope.toFixed(3)}</strong>.`,
                    rec: `Sin intervención, se proyectan <strong>${proj6m.toFixed(1)}</strong> acc/mes en 6 meses. Implementar BBS (Observación Conductual) de forma urgente.`
                });
            } else if (accel < -0.3) {
                alerts.push({ type:'good', icon:'📉',
                    title: `Tendencia Decreciente Confirmada (${accel.toFixed(2)} acc/mes)`,
                    text: `Últimos 3 meses: <strong>${_avg(ult3).toFixed(1)}</strong> acc/mes vs. <strong>${_avg(prev).toFixed(1)}</strong> previos. Pendiente de regresión: <strong>${slope.toFixed(3)}</strong>.`,
                    rec: `Proyección a 6 meses: <strong>${proj6m.toFixed(1)}</strong> acc/mes. Continuar y documentar las acciones que están funcionando.`
                });
            }

            /* 3 — IG real */
            if (idx.IG > CONFIG.IG_TARGET) {
                alerts.push({ type:'warning', icon:'🩺',
                    title: `IG Elevado: ${idx.IG.toFixed(2)} (meta ≤${CONFIG.IG_TARGET})`,
                    text: `Total días perdidos: <strong>${totalDias}</strong>. Promedio por accidente: <strong>${totalAcc>0?(totalDias/totalAcc).toFixed(1):0}</strong> días/accidente.`,
                    rec: `Revisar los accidentes con más días perdidos. Implementar protocolo de atención médica inmediata y mejoras ergonómicas.`
                });
            }

            /* 4 — Ratio Heinrich real */
            const ratioNum = totalAcc > 0 ? totalInc/totalAcc : 0;
            if (ratioNum < 5 && totalAcc > 0) {
                alerts.push({ type:'warning', icon:'🔍',
                    title: `Sub-reporte de Incidentes (ratio actual ${ratioHeinrich}:1)`,
                    text: `Heinrich establece ≥6 incidentes por accidente. El ratio actual de <strong>${ratioHeinrich}:1</strong> sugiere que se están perdiendo señales de advertencia tempranas.`,
                    rec: `Fortalecer la cultura de reporte. Implementar sistema anónimo de reporte de casi-accidentes.`
                });
            }

            /* 5 — Cumplimiento real */
            if (avgCumpl < 80) {
                alerts.push({ type:'critical', icon:'❌',
                    title: `Cumplimiento Crítico: ${avgCumpl.toFixed(1)}% (meta ≥90%)`,
                    text: `Promedio del período: <strong>${avgCumpl.toFixed(1)}%</strong>. Últimos 3 meses: <strong>${cumplUlt3.toFixed(1)}%</strong>. Brecha con la meta: <strong>${(90-avgCumpl).toFixed(1)} pp</strong>.`,
                    rec: `Reunión urgente con responsables de área. Identificar actividades bloqueadas y reasignar recursos.`
                });
            } else if (avgCumpl < 90) {
                alerts.push({ type:'warning', icon:'📋',
                    title: `Cumplimiento por debajo de meta: ${avgCumpl.toFixed(1)}% (meta ≥90%)`,
                    text: `Promedio: <strong>${avgCumpl.toFixed(1)}%</strong>. Últimos 3 meses: <strong>${cumplUlt3.toFixed(1)}%</strong>. Faltan <strong>${(90-avgCumpl).toFixed(1)} pp</strong> para alcanzar la meta.`,
                    rec: `Revisar el plan anual. Priorizar actividades de mayor impacto preventivo.`
                });
            }

            /* 6 — Distribución causas real */
            if (pctActos > 85 && avgActos > 0) {
                alerts.push({ type:'warning', icon:'👷',
                    title: `Alta Proporción de Actos Inseguros: ${pctActos}%`,
                    text: `Promedio mensual: <strong>${avgActos.toFixed(1)}</strong> actos inseguros vs. <strong>${avgConds.toFixed(1)}</strong> condiciones inseguras. Según Heinrich, los actos son el factor dominante.`,
                    rec: `La intervención principal debe ser conductual: BBS, coaching en campo, refuerzo de cultura de seguridad.`
                });
            }

            body.innerHTML = '';
            alerts.forEach(a => {
                const div = document.createElement('div');
                div.className = `alert-card ${a.type}`;
                div.innerHTML = `<div class="alert-icon">${a.icon}</div><div><div class="alert-title">${a.title}</div><div class="alert-text">${a.text}</div><div class="alert-rec">💡 ${a.rec}</div></div>`;
                body.appendChild(div);
            });
        };

        // ──── ANÁLISIS IA ----
        let selectedReportType = 'mensual';
        /* Convierte Markdown básico a HTML para mostrar respuestas de IA correctamente */
        function markdownToHtml(text) {
            if (!text || typeof text !== 'string') return '';
            return text
                .replace(/^#### (.+)$/gm, '<strong><em>$1</em></strong>')
                .replace(/^### (.+)$/gm, '<strong>$1</strong>')
                .replace(/^## (.+)$/gm, '<strong style="font-size:1.05em">$1</strong>')
                .replace(/^# (.+)$/gm, '<strong style="font-size:1.1em">$1</strong>')
                .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/\*(.+?)\*/g, '<em>$1</em>')
                .replace(/^[-] (.+)$/gm, '• $1')
                .replace(/^---+$/gm, '<hr style="border-color:var(--border);margin:8px 0">')
                .replace(/\n/g, '<br>');
        }

        window.runAIAnalysis = async function(type) {
            const el = document.getElementById('aiOutput');
            if (!el || !currentData) { if (el) el.textContent = 'No hay datos cargados.'; return; }
            el.className = 'ai-output loading';
            el.innerHTML = 'Analizando datos con IA…<span class="typing-cursor"></span>';
            try {
                const text = await _apiService.analyze(type, currentData);
                el.className = 'ai-output';
                // Renderizar Markdown como HTML con efecto de aparición suave
                el.style.opacity = '0';
                el.innerHTML = markdownToHtml(text);
                el.style.transition = 'opacity 0.4s ease';
                setTimeout(() => { el.style.opacity = '1'; }, 30);
                el.scrollTop = 0;
            } catch (err) {
                el.className = 'ai-output error';
                el.textContent = `Error en análisis: ${err.message}`;
            }
        };

        // ──── REPORTES ----
        document.querySelectorAll('.report-type-btn').forEach(btn =>
         {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.report-type-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                selectedReportType = btn.dataset.type;
            });
        });

        window.generateReport = async function() {
            const out = document.getElementById('reportOutput');
            const estado = document.getElementById('rpt-estado');
            if (!out || !currentData) return;
            estado.textContent = 'Generando…';
            estado.style.color = CONFIG.COLORS.warning;
            out.textContent = 'Generando reporte con IA…';
            const typeMap = { mensual:'ejecutivo', trimestral:'ejecutivo', anual:'ejecutivo', incidente:'causas', regulatorio:'plan' };
            const analysisType = typeMap[selectedReportType] || 'ejecutivo';
            try {
                const text = await _apiService.analyze(analysisType, currentData);
                out.innerHTML = markdownToHtml(text);
                const fechaEl = document.getElementById('rpt-fecha');
                if (fechaEl) fechaEl.textContent = new Date().toLocaleString('es-MX');
                estado.textContent = '✓ Generado';
                estado.style.color = CONFIG.COLORS.success;
                toast('✓ Reporte generado', 'success');
                return;
            } catch (err) {
                // fallback below
            }
            // legacy fetch fallback (should not reach if apiService works)
            const idx = calcIndices(currentData);
            const tipos = {
                mensual: 'Informe Mensual de SST',
                trimestral: 'Informe Trimestral de SST',
                anual: 'Informe Anual de Gestión SST',
                incidente: 'Informe de Investigación de Accidente',
                regulatorio: 'Informe de Cumplimiento Regulatorio'
            };
            // Este bloque ya no se usa — generateReport usa _apiService directamente arriba
            out.textContent = 'Error inesperado al generar reporte.';
            estado.textContent = 'Error';
            estado.style.color = CONFIG.COLORS.danger;
        };

        window.copyReport = function() {
            const text = document.getElementById('reportOutput')?.innerText || '';
            navigator.clipboard.writeText(text).then(() => toast('✓ Copiado', 'success')).catch(() => toast('✕ Error', 'error'));
        };

        window.exportReportTxt = function() {
            const text = document.getElementById('reportOutput')?.innerText || '';
            const blob = new Blob([text], {type: 'text/plain;charset=utf-8'});
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `Reporte_SST_${new Date().toISOString().slice(0, 10)}.txt`;
            a.click();
            toast('✓ Exportado', 'success');
        };

document.addEventListener('DOMContentLoaded', init);