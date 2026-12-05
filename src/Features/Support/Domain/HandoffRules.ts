/**
 * Reglas de derivación a una persona.
 *
 * Se aplican al texto del visitante y a la respuesta del asistente. Son puras
 * y multilingües (es/ca/en/fr) para que la derivación no dependa del modelo.
 */

/** Pide explícitamente una persona del equipo. */
const HUMAN_RE =
  /(hablar con (una |alguien|un |el )?(persona|humano|humana|agente|operador|asesor|equipo)|atenci[oó]n humana|persona real|quiero un humano|operador|speak (to|with) (a )?(human|person|agent|someone)|talk to (a )?(human|person|agent)|real person|parler (à|avec) (une |un )?(personne|humain|conseiller|agent)|une personne r[eé]elle|conseiller)/i;

/** El asistente ha dicho que no sabe o que falta información. */
const UNKNOWN_RE =
  /(no (tengo|dispongo de|cuento con) (acceso a |esa |la |suficiente )?(la )?informaci[oó]n|no tengo acceso|no lo s[eé]|no puedo (responder|confirmar|ayudarte con eso|resolver)|no aparece en (la |mi )?base|no est[aá] en (la |mi )?base de conocimiento|no encuentro (esa |la )?informaci[oó]n|i (don'?t|do not) (know|have (that|enough|the|access to (that|the))? information)|there('s| is) no information|not in (the |my )?knowledge base|i can'?t (answer|confirm|help with that)|je ne (sais|dispose)|pas (d'|dans (la |ma )?)?(acc[eè]s|base de connaissance)|aucune information)/i;

/** El asistente ofrece derivar a una persona ante una duda. */
const HANDOFF_OFFER_RE =
  /((paso|derivo|contacto|conecto) (con|a) (una |un )?(persona|humano|humana|agente|compa[ñn]er[oa]|equipo)|hablar con (una |un )?(persona|humano|agente|equipo)|(connect|transfer) you (with|to) (a )?(human|person|agent|teammate)|speak (to|with) (a )?(human|person|agent)|vous (mets|passe|transf[eè]re) en relation|parler (à|avec) (une |un )?(personne|humain|conseiller|agent))/i;

export function wantsHuman(text: string): boolean {
  return HUMAN_RE.test(text);
}

export function looksUncertain(text: string): boolean {
  return UNKNOWN_RE.test(text) || HANDOFF_OFFER_RE.test(text);
}
