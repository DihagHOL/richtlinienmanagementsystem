'use strict';

/**
 * Normen-Katalog
 * ==============
 * Rein statische Referenzdaten – keine externen Dienste, keine KI. Grundlage
 * für den „Normbezug" je Regelwerk, die Abdeckungs-Heatmap und die SoA.
 *
 * Der Katalog begann als reiner ISMS-Katalog (ISO/IEC 27001:2022 + NIS2). Das
 * Konzernregelwerk umfasst aber sieben Kategorien – von Steuern bis
 * Arbeitssicherheit. Für Datenschutz, KI, Lieferkette, Hinweisgeberschutz,
 * Arbeitsschutz, Umwelt, Recht und IKS gab es bis dahin nichts, worauf ein
 * Regelwerk hätte zeigen können.
 *
 * Jede Gruppe trägt eine `art`. Daran hängen zwei Unterscheidungen:
 *   • ISMS-Kennzahlen (Heatmap, Cockpit) rechnen nur über 'klausel', 'annex'
 *     und 'nis2' – sonst verwässerten die neuen Regelwerke die ISO-Prozente.
 *   • Die SoA entscheidet nur über 'annex'. Klauseln, Gesetze und Verordnungen
 *     gelten, weil sie gelten; „nicht anwendbar" ist dort keine Option.
 */

const NORMEN = [
  { group: 'ISO 27001: Klauseln (Managementsystem)', art: 'klausel', items: [
    { id: '4.1',  label: 'Verstehen der Organisation und ihres Kontexts' },
    { id: '4.2',  label: 'Erfordernisse und Erwartungen interessierter Parteien' },
    { id: '4.3',  label: 'Festlegen des Anwendungsbereichs des ISMS' },
    { id: '4.4',  label: 'Informationssicherheits-Managementsystem' },
    { id: '5.1',  label: 'Führung und Verpflichtung' },
    { id: '5.2',  label: 'Politik' },
    { id: '5.3',  label: 'Rollen, Verantwortlichkeiten und Befugnisse' },
    { id: '6.1',  label: 'Maßnahmen zum Umgang mit Risiken und Chancen' },
    { id: '6.2',  label: 'Informationssicherheitsziele und Planung zu deren Erreichung' },
    { id: '6.3',  label: 'Planung von Änderungen' },
    { id: '7.1',  label: 'Ressourcen' },
    { id: '7.2',  label: 'Kompetenz' },
    { id: '7.3',  label: 'Bewusstsein' },
    { id: '7.4',  label: 'Kommunikation' },
    { id: '7.5',  label: 'Dokumentierte Information' },
    { id: '8.1',  label: 'Betriebliche Planung und Steuerung' },
    { id: '8.2',  label: 'Informationssicherheitsrisikobeurteilung' },
    { id: '8.3',  label: 'Informationssicherheitsrisikobehandlung' },
    { id: '9.1',  label: 'Überwachung, Messung, Analyse und Bewertung' },
    { id: '9.2',  label: 'Internes Audit' },
    { id: '9.3',  label: 'Managementbewertung' },
    { id: '10.1', label: 'Fortlaufende Verbesserung' },
    { id: '10.2', label: 'Nichtkonformität und Korrekturmaßnahmen' },
  ] },
  { group: 'Annex A.5: Organisatorische Controls', art: 'annex', items: [
    { id: 'A.5.1',  label: 'Informationssicherheitsrichtlinien' },
    { id: 'A.5.2',  label: 'Informationssicherheitsrollen und -verantwortlichkeiten' },
    { id: 'A.5.3',  label: 'Aufgabentrennung' },
    { id: 'A.5.4',  label: 'Verantwortung des Managements' },
    { id: 'A.5.5',  label: 'Kontakt mit Behörden' },
    { id: 'A.5.6',  label: 'Kontakt mit speziellen Interessengruppen' },
    { id: 'A.5.7',  label: 'Bedrohungsanalyse (Threat Intelligence)' },
    { id: 'A.5.8',  label: 'Informationssicherheit im Projektmanagement' },
    { id: 'A.5.9',  label: 'Inventar der Informationen und anderer damit verbundener Werte' },
    { id: 'A.5.10', label: 'Akzeptable Nutzung von Informationen und anderen Werten' },
    { id: 'A.5.11', label: 'Rückgabe von Werten' },
    { id: 'A.5.12', label: 'Klassifizierung von Informationen' },
    { id: 'A.5.13', label: 'Kennzeichnung von Informationen' },
    { id: 'A.5.14', label: 'Informationsübertragung' },
    { id: 'A.5.15', label: 'Zugangssteuerung' },
    { id: 'A.5.16', label: 'Identitätsmanagement' },
    { id: 'A.5.17', label: 'Authentisierungsinformationen' },
    { id: 'A.5.18', label: 'Zugangsrechte' },
    { id: 'A.5.19', label: 'Informationssicherheit in Lieferantenbeziehungen' },
    { id: 'A.5.20', label: 'Behandlung der Informationssicherheit in Lieferantenvereinbarungen' },
    { id: 'A.5.21', label: 'Umgang mit der Informationssicherheit in der IKT-Lieferkette' },
    { id: 'A.5.22', label: 'Überwachung, Überprüfung und Änderung von Lieferantendienstleistungen' },
    { id: 'A.5.23', label: 'Informationssicherheit bei der Nutzung von Cloud-Diensten' },
    { id: 'A.5.24', label: 'Planung und Vorbereitung der Handhabung von Informationssicherheitsvorfällen' },
    { id: 'A.5.25', label: 'Beurteilung und Entscheidung über Informationssicherheitsereignisse' },
    { id: 'A.5.26', label: 'Reaktion auf Informationssicherheitsvorfälle' },
    { id: 'A.5.27', label: 'Erkenntnisse aus Informationssicherheitsvorfällen' },
    { id: 'A.5.28', label: 'Sammeln von Beweismaterial' },
    { id: 'A.5.29', label: 'Informationssicherheit während einer Störung' },
    { id: 'A.5.30', label: 'IKT-Bereitschaft für Business Continuity' },
    { id: 'A.5.31', label: 'Rechtliche, gesetzliche, regulatorische und vertragliche Anforderungen' },
    { id: 'A.5.32', label: 'Geistige Eigentumsrechte' },
    { id: 'A.5.33', label: 'Schutz von Aufzeichnungen' },
    { id: 'A.5.34', label: 'Privatsphäre und Schutz personenbezogener Daten (PII)' },
    { id: 'A.5.35', label: 'Unabhängige Überprüfung der Informationssicherheit' },
    { id: 'A.5.36', label: 'Einhaltung von Richtlinien, Regeln und Standards' },
    { id: 'A.5.37', label: 'Dokumentierte Betriebsabläufe' },
  ] },
  { group: 'Annex A.6: Personenbezogene Controls', art: 'annex', items: [
    { id: 'A.6.1', label: 'Sicherheitsüberprüfung (Screening)' },
    { id: 'A.6.2', label: 'Beschäftigungs- und Arbeitsvertragsbedingungen' },
    { id: 'A.6.3', label: 'Informationssicherheitsbewusstsein, -ausbildung und -schulung' },
    { id: 'A.6.4', label: 'Maßregelungsprozess (Disziplinarverfahren)' },
    { id: 'A.6.5', label: 'Verantwortlichkeiten bei Beendigung/Änderung der Beschäftigung' },
    { id: 'A.6.6', label: 'Vertraulichkeits- oder Geheimhaltungsvereinbarungen' },
    { id: 'A.6.7', label: 'Remote-Arbeit (Telearbeit)' },
    { id: 'A.6.8', label: 'Meldung von Informationssicherheitsereignissen' },
  ] },
  { group: 'Annex A.7: Physische Controls', art: 'annex', items: [
    { id: 'A.7.1',  label: 'Physische Sicherheitsperimeter' },
    { id: 'A.7.2',  label: 'Physischer Zutritt' },
    { id: 'A.7.3',  label: 'Sicherung von Büros, Räumen und Einrichtungen' },
    { id: 'A.7.4',  label: 'Physische Sicherheitsüberwachung' },
    { id: 'A.7.5',  label: 'Schutz vor physischen und umweltbedingten Bedrohungen' },
    { id: 'A.7.6',  label: 'Arbeiten in Sicherheitsbereichen' },
    { id: 'A.7.7',  label: 'Aufgeräumter Arbeitsplatz und Bildschirmsperre' },
    { id: 'A.7.8',  label: 'Platzierung und Schutz von Geräten' },
    { id: 'A.7.9',  label: 'Sicherheit von Werten außerhalb der Räumlichkeiten' },
    { id: 'A.7.10', label: 'Speichermedien' },
    { id: 'A.7.11', label: 'Versorgungseinrichtungen' },
    { id: 'A.7.12', label: 'Sicherheit der Verkabelung' },
    { id: 'A.7.13', label: 'Instandhaltung von Geräten' },
    { id: 'A.7.14', label: 'Sichere Entsorgung oder Wiederverwendung von Geräten' },
  ] },
  { group: 'Annex A.8: Technologische Controls', art: 'annex', items: [
    { id: 'A.8.1',  label: 'Endgeräte der Benutzer' },
    { id: 'A.8.2',  label: 'Privilegierte Zugangsrechte' },
    { id: 'A.8.3',  label: 'Informationszugangsbeschränkung' },
    { id: 'A.8.4',  label: 'Zugang zum Quellcode' },
    { id: 'A.8.5',  label: 'Sichere Authentisierung' },
    { id: 'A.8.6',  label: 'Kapazitätssteuerung' },
    { id: 'A.8.7',  label: 'Schutz gegen Schadsoftware' },
    { id: 'A.8.8',  label: 'Handhabung von technischen Schwachstellen' },
    { id: 'A.8.9',  label: 'Konfigurationsmanagement' },
    { id: 'A.8.10', label: 'Löschung von Informationen' },
    { id: 'A.8.11', label: 'Datenmaskierung' },
    { id: 'A.8.12', label: 'Verhinderung von Datenlecks (DLP)' },
    { id: 'A.8.13', label: 'Sicherung von Informationen (Backup)' },
    { id: 'A.8.14', label: 'Redundanz von informationsverarbeitenden Einrichtungen' },
    { id: 'A.8.15', label: 'Protokollierung (Logging)' },
    { id: 'A.8.16', label: 'Überwachungsaktivitäten' },
    { id: 'A.8.17', label: 'Uhrensynchronisation' },
    { id: 'A.8.18', label: 'Nutzung von privilegierten Hilfsprogrammen' },
    { id: 'A.8.19', label: 'Installation von Software auf Systemen im Betrieb' },
    { id: 'A.8.20', label: 'Netzwerksicherheit' },
    { id: 'A.8.21', label: 'Sicherheit von Netzwerkdiensten' },
    { id: 'A.8.22', label: 'Trennung von Netzwerken' },
    { id: 'A.8.23', label: 'Webfilterung' },
    { id: 'A.8.24', label: 'Nutzung von Kryptographie' },
    { id: 'A.8.25', label: 'Lebenszyklus einer sicheren Entwicklung' },
    { id: 'A.8.26', label: 'Anforderungen an die Anwendungssicherheit' },
    { id: 'A.8.27', label: 'Sichere Systemarchitektur und Engineering-Prinzipien' },
    { id: 'A.8.28', label: 'Sichere Codierung' },
    { id: 'A.8.29', label: 'Sicherheitsprüfung bei Entwicklung und Abnahme' },
    { id: 'A.8.30', label: 'Ausgegliederte Entwicklung' },
    { id: 'A.8.31', label: 'Trennung von Entwicklungs-, Test- und Produktivumgebungen' },
    { id: 'A.8.32', label: 'Änderungssteuerung' },
    { id: 'A.8.33', label: 'Testinformationen' },
    { id: 'A.8.34', label: 'Schutz von Informationssystemen während Audittests' },
  ] },
  { group: 'NIS2 (Richtlinie (EU) 2022/2555)', art: 'nis2', items: [
    { id: 'NIS2-20',     label: 'Art. 20: Governance / Verantwortung der Leitungsorgane' },
    { id: 'NIS2-21.2a',  label: 'Art. 21(2a): Risikoanalyse & Sicherheit der Informationssysteme' },
    { id: 'NIS2-21.2b',  label: 'Art. 21(2b): Bewältigung von Sicherheitsvorfällen' },
    { id: 'NIS2-21.2c',  label: 'Art. 21(2c): Business Continuity, Backup, Krisenmanagement' },
    { id: 'NIS2-21.2d',  label: 'Art. 21(2d): Sicherheit der Lieferkette' },
    { id: 'NIS2-21.2e',  label: 'Art. 21(2e): Sicherheit bei Beschaffung/Entwicklung/Wartung' },
    { id: 'NIS2-21.2f',  label: 'Art. 21(2f): Bewertung der Wirksamkeit der Maßnahmen' },
    { id: 'NIS2-21.2g',  label: 'Art. 21(2g): Cyberhygiene & Schulung' },
    { id: 'NIS2-21.2h',  label: 'Art. 21(2h): Kryptographie und Verschlüsselung' },
    { id: 'NIS2-21.2i',  label: 'Art. 21(2i): Personalsicherheit, Zugriffskontrolle, Asset-Mgmt.' },
    { id: 'NIS2-21.2j',  label: 'Art. 21(2j): MFA & gesicherte Kommunikation' },
    { id: 'NIS2-23',     label: 'Art. 23: Meldepflichten (24 h / 72 h / 1 Monat)' },
  ] },

  /* ── NIS2 in deutschem Recht ──
     Der Katalog zitierte bisher nur die Richtlinie. Geprüft wird nach dem
     Umsetzungsgesetz – die Paragraphen folgen dem BSIG n. F. (NIS2UmsuCG). */
  { group: 'NIS2-Umsetzung Deutschland (BSIG n. F.)', art: 'nis2-de', items: [
    { id: 'BSIG-28', label: '§ 28: Besonders wichtige und wichtige Einrichtungen' },
    { id: 'BSIG-30', label: '§ 30: Risikomanagementmaßnahmen' },
    { id: 'BSIG-31', label: '§ 31: Besondere Anforderungen an Betreiber kritischer Anlagen' },
    { id: 'BSIG-32', label: '§ 32: Meldepflichten (Früh-, Folge-, Abschlussmeldung)' },
    { id: 'BSIG-33', label: '§ 33: Registrierungspflicht' },
    { id: 'BSIG-38', label: '§ 38: Umsetzung, Überwachung und Schulung durch die Geschäftsleitung' },
    { id: 'BSIG-39', label: '§ 39: Aufsicht und Durchsetzung' },
  ] },

  /* ── Datenschutz ──
     Zwei gültige Konzernrichtlinien (Datenschutz, Datenschutz-Organisation)
     hatten bis hierher nur A.5.34 als Anker. */
  { group: 'Datenschutz (DSGVO / BDSG)', art: 'datenschutz', items: [
    { id: 'DSGVO-5',  label: 'Art. 5: Grundsätze für die Verarbeitung' },
    { id: 'DSGVO-6',  label: 'Art. 6: Rechtmäßigkeit der Verarbeitung' },
    { id: 'DSGVO-7',  label: 'Art. 7: Bedingungen für die Einwilligung' },
    { id: 'DSGVO-9',  label: 'Art. 9: Besondere Kategorien personenbezogener Daten' },
    { id: 'DSGVO-12', label: 'Art. 12: Transparenz und Modalitäten' },
    { id: 'DSGVO-13', label: 'Art. 13/14: Informationspflichten bei der Erhebung' },
    { id: 'DSGVO-15', label: 'Art. 15 bis 22: Rechte der betroffenen Person' },
    { id: 'DSGVO-24', label: 'Art. 24: Verantwortung des Verantwortlichen' },
    { id: 'DSGVO-25', label: 'Art. 25: Datenschutz durch Technikgestaltung und Voreinstellungen' },
    { id: 'DSGVO-26', label: 'Art. 26: Gemeinsam Verantwortliche' },
    { id: 'DSGVO-28', label: 'Art. 28: Auftragsverarbeiter (AVV)' },
    { id: 'DSGVO-30', label: 'Art. 30: Verzeichnis von Verarbeitungstätigkeiten' },
    { id: 'DSGVO-32', label: 'Art. 32: Sicherheit der Verarbeitung' },
    { id: 'DSGVO-33', label: 'Art. 33: Meldung von Datenschutzverletzungen (72 h)' },
    { id: 'DSGVO-34', label: 'Art. 34: Benachrichtigung der betroffenen Person' },
    { id: 'DSGVO-35', label: 'Art. 35: Datenschutz-Folgenabschätzung' },
    { id: 'DSGVO-37', label: 'Art. 37 bis 39: Datenschutzbeauftragter' },
    { id: 'DSGVO-44', label: 'Art. 44 bis 49: Übermittlung in Drittländer' },
    { id: 'BDSG-26',  label: '§ 26 BDSG: Datenverarbeitung im Beschäftigungsverhältnis' },
  ] },

  /* ── KI ──
     Die KI-Konzernrichtlinie ist final und das KI-Dashboard stuft Risikoklassen
     ein – ohne Artikel, auf den sich das berufen könnte. DIHAG ist Betreiber,
     nicht Anbieter: die Betreiberpflichten stehen deshalb im Vordergrund. */
  { group: 'KI-Verordnung (VO (EU) 2024/1689)', art: 'ki', items: [
    { id: 'KIVO-3',  label: 'Art. 3: Begriffsbestimmungen (KI-System, Betreiber, Anbieter)' },
    { id: 'KIVO-4',  label: 'Art. 4: KI-Kompetenz der Beschäftigten' },
    { id: 'KIVO-5',  label: 'Art. 5: Verbotene Praktiken im KI-Bereich' },
    { id: 'KIVO-6',  label: 'Art. 6 + Anhang III: Einstufung als Hochrisiko-KI-System' },
    { id: 'KIVO-25', label: 'Art. 25: Verantwortlichkeiten entlang der KI-Wertschöpfungskette' },
    { id: 'KIVO-26', label: 'Art. 26: Pflichten der Betreiber von Hochrisiko-KI-Systemen' },
    { id: 'KIVO-27', label: 'Art. 27: Grundrechte-Folgenabschätzung' },
    { id: 'KIVO-50', label: 'Art. 50: Transparenz, Kennzeichnung KI-erzeugter Inhalte' },
    { id: 'KIVO-86', label: 'Art. 86: Recht auf Erläuterung der Einzelfallentscheidung' },
    { id: 'KIVO-99', label: 'Art. 99: Sanktionen' },
  ] },

  /* ── Lieferkette ──
     „Grundsatzerklärung Menschenrechtsstrategie" und „Human Rights Risk
     Management" stehen in der Governance-Mappe als offen – hier ist das Raster,
     an dem sie sich bauen lassen. */
  { group: 'Lieferkette (LkSG)', art: 'lieferkette', items: [
    { id: 'LKSG-3',  label: '§ 3: Sorgfaltspflichten' },
    { id: 'LKSG-4',  label: '§ 4: Risikomanagement und Zuständigkeit' },
    { id: 'LKSG-5',  label: '§ 5: Risikoanalyse' },
    { id: 'LKSG-6',  label: '§ 6: Präventionsmaßnahmen, Grundsatzerklärung' },
    { id: 'LKSG-7',  label: '§ 7: Abhilfemaßnahmen' },
    { id: 'LKSG-8',  label: '§ 8: Beschwerdeverfahren' },
    { id: 'LKSG-9',  label: '§ 9: Mittelbare Zulieferer' },
    { id: 'LKSG-10', label: '§ 10: Dokumentations- und Berichtspflicht' },
  ] },

  { group: 'Hinweisgeberschutz (HinSchG)', art: 'hinweisgeber', items: [
    { id: 'HINSCHG-8',  label: '§ 8: Vertraulichkeitsgebot' },
    { id: 'HINSCHG-12', label: '§ 12: Pflicht zur Einrichtung interner Meldestellen' },
    { id: 'HINSCHG-13', label: '§ 13: Aufgaben der internen Meldestelle' },
    { id: 'HINSCHG-16', label: '§ 16: Interner Meldekanal' },
    { id: 'HINSCHG-17', label: '§ 17: Verfahren bei internen Meldungen' },
    { id: 'HINSCHG-36', label: '§ 36: Verbot von Repressalien' },
  ] },

  /* ── Arbeitsschutz ──
     Gießereibetrieb: „Sicherheit und Gesundheit am Arbeitsplatz" und
     „Arbeitsmedizinische Vorsorge" stehen als eigene Konzernregelungen an. */
  { group: 'Arbeitsschutz (ISO 45001 / ArbSchG)', art: 'arbeitsschutz', items: [
    { id: 'ISO45001-5.4',   label: 'ISO 45001 5.4: Konsultation und Beteiligung der Beschäftigten' },
    { id: 'ISO45001-6.1.2', label: 'ISO 45001 6.1.2: Gefährdungserkennung und Risikobeurteilung' },
    { id: 'ISO45001-7.2',   label: 'ISO 45001 7.2: Kompetenz und Unterweisung' },
    { id: 'ISO45001-8.1.2', label: 'ISO 45001 8.1.2: Beseitigung von Gefahren, Minderung von Risiken' },
    { id: 'ISO45001-8.2',   label: 'ISO 45001 8.2: Notfallplanung und -reaktion' },
    { id: 'ISO45001-10.2',  label: 'ISO 45001 10.2: Vorfall, Nichtkonformität, Korrekturmaßnahmen' },
    { id: 'ARBSCHG-3',      label: '§ 3 ArbSchG: Grundpflichten des Arbeitgebers' },
    { id: 'ARBSCHG-5',      label: '§ 5 ArbSchG: Gefährdungsbeurteilung' },
    { id: 'ARBSCHG-6',      label: '§ 6 ArbSchG: Dokumentation' },
    { id: 'ARBSCHG-12',     label: '§ 12 ArbSchG: Unterweisung' },
    { id: 'ARBMEDVV-2',     label: '§ 2 ArbMedVV: Arbeitsmedizinische Vorsorge' },
  ] },

  /* ── Umwelt und Nachhaltigkeit ──
     Eine Gießerei ist energie- und stoffintensiv; ISO 50001 gehört deshalb
     dazu, nicht nur ISO 14001. */
  { group: 'Umwelt & Nachhaltigkeit (ISO 14001 / ISO 50001 / CSRD)', art: 'umwelt', items: [
    { id: 'ISO14001-6.1.2', label: 'ISO 14001 6.1.2: Umweltaspekte' },
    { id: 'ISO14001-6.1.3', label: 'ISO 14001 6.1.3: Bindende Verpflichtungen' },
    { id: 'ISO14001-8.1',   label: 'ISO 14001 8.1: Betriebliche Planung und Steuerung' },
    { id: 'ISO14001-8.2',   label: 'ISO 14001 8.2: Notfallvorsorge und Gefahrenabwehr' },
    { id: 'ISO14001-9.1.2', label: 'ISO 14001 9.1.2: Bewertung der Einhaltung von Verpflichtungen' },
    { id: 'ISO50001-6.3',   label: 'ISO 50001 6.3: Energetische Bewertung' },
    { id: 'KRWG-7',         label: '§ 7 KrWG: Grundpflichten der Kreislaufwirtschaft' },
    { id: 'ESRS-E1',        label: 'ESRS E1: Klimawandel' },
    { id: 'ESRS-E5',        label: 'ESRS E5: Ressourcennutzung und Kreislaufwirtschaft' },
    { id: 'ESRS-S1',        label: 'ESRS S1: Eigene Belegschaft' },
    { id: 'ESRS-G1',        label: 'ESRS G1: Unternehmenspolitik und Unternehmenskultur' },
  ] },

  /* ── Recht und Compliance ──
     Kartellrecht, Exportkontrolle, AntiKorruption, Hinweisgebersystem und der
     Verhaltenskodex sind eigene Konzernregelungen – bisher ohne Normanker. */
  { group: 'Recht & Compliance', art: 'recht', items: [
    { id: 'AEUV-101',         label: 'Art. 101/102 AEUV: Kartellverbot, Missbrauch einer marktbeherrschenden Stellung' },
    { id: 'GWB-1',            label: '§ 1 GWB: Verbot wettbewerbsbeschränkender Vereinbarungen' },
    { id: 'STGB-299',         label: '§§ 299, 331 bis 334 StGB: Bestechlichkeit und Bestechung' },
    { id: 'ISO37001',         label: 'ISO 37001: Anti-Bribery-Managementsystem' },
    { id: 'AWG-AWV',          label: 'AWG / AWV: Außenwirtschaftsrecht, Genehmigungspflichten' },
    { id: 'DUALUSE-2021-821', label: 'VO (EU) 2021/821: Güter mit doppeltem Verwendungszweck (Dual Use)' },
    { id: 'GWG-4',            label: '§§ 4 bis 10 GwG: Geldwäscheprävention, Sorgfaltspflichten' },
    { id: 'AGG-12',           label: '§ 12 AGG: Maßnahmen und Pflichten des Arbeitgebers' },
    { id: 'DCGK',             label: 'Deutscher Corporate Governance Kodex (DCGK)' },
  ] },

  /* ── Internes Kontrollsystem ──
     „IKS", „KontraG-Risk Management" und „Funktionstrennung in SAP (SOD)"
     stehen in der Mappe – mit Ankern lassen sie sich prüfen. */
  { group: 'IKS & Risikofrüherkennung', art: 'iks', items: [
    { id: 'AKTG-91-2',  label: '§ 91 Abs. 2 AktG: Risikofrüherkennungssystem (KonTraG)' },
    { id: 'AKTG-91-3',  label: '§ 91 Abs. 3 AktG: Internes Kontroll- und Risikomanagementsystem (FISG)' },
    { id: 'IDW-PS-980', label: 'IDW PS 980: Compliance-Management-System' },
    { id: 'IDW-PS-340', label: 'IDW PS 340: Prüfung des Risikofrüherkennungssystems' },
    { id: 'COSO-IC',    label: 'COSO Internal Control: Rahmenwerk für das IKS' },
    { id: 'HGB-289',    label: '§ 289 HGB: Lagebericht, Risikoberichterstattung' },
  ] },
];

/* ── BSI IT-Grundschutz-Kompendium ──
   Die 111 Bausteine der Edition 2023, gegliedert nach Schichten. Sie stehen neben NORMEN,
   nicht darin: Der Grundschutz ist für Unternehmen freiwillig. In NORMEN zählte die SoA jeden
   Baustein als „gilt ohne Entscheidung", und die Quoten der IMS-Abdeckung kippten.
   Kennung und Titel stammen von der Baustein-Seite des BSI (abgerufen am 18.12.2026). Die
   Anforderungstexte bleiben beim BSI, `pdf` führt dorthin. */
const BSI_EDITION = 'Edition 2023';
const BSI_UEBERSICHT = 'https://www.bsi.bund.de/DE/Themen/Unternehmen-und-Organisationen/Standards-und-Zertifizierung/IT-Grundschutz/IT-Grundschutz-Kompendium/IT-Grundschutz-Bausteine/Bausteine_Download_Edition_node.html';
const BSI_PDF_ABLAGE = 'https://www.bsi.bund.de/SharedDocs/Downloads/DE/BSI/Grundschutz/IT-GS-Kompendium_Einzel_PDFs_2023/';
const BSI_GRUNDSCHUTZ = [
  { group: 'BSI ISMS: Sicherheitsmanagement', kurz: 'ISMS', art: 'bsi', ordner: '01_ISMS_Sicherheitsmanagement', items: [
    { id: 'ISMS.1', label: 'Sicherheitsmanagement', pdf: 'ISMS_1_Sicherheitsmanagement_Edition_2023.pdf', v: 3 },
  ] },
  { group: 'BSI ORP: Organisation und Personal', kurz: 'ORP', art: 'bsi', ordner: '02_ORP_Organisation_und_Personal', items: [
    { id: 'ORP.1', label: 'Organisation', pdf: 'ORP_1_Organisation_Edition_2023.pdf', v: 3 },
    { id: 'ORP.2', label: 'Personal', pdf: 'ORP_2_Personal_Editon_2023.pdf', v: 4 },
    { id: 'ORP.3', label: 'Sensibilisierung und Schulung zur Informationssicherheit', pdf: 'ORP_3_Sensibilisierung_und_Schulung_Editon_2023.pdf', v: 3 },
    { id: 'ORP.4', label: 'Identitäts- und Berechtigungsmanagement', pdf: 'ORP_4_Identitaets_und_Berechtigungsmanagement_Editon_2023.pdf', v: 3 },
    { id: 'ORP.5', label: 'Compliance Management (Anforderungsmanagement)', pdf: 'ORP_5_Compliance_Management_Editon_2023.pdf', v: 3 },
  ] },
  { group: 'BSI CON: Konzeption und Vorgehensweise', kurz: 'CON', art: 'bsi', ordner: '03_CON_Konzepte_und_Vorgehensweisen', items: [
    { id: 'CON.1', label: 'Kryptokonzept', pdf: 'CON_1_Kryptokonzept_Edition_2023.pdf', v: 3 },
    { id: 'CON.2', label: 'Datenschutz', pdf: 'CON_2_Datenschutz_Edition_2023.pdf', v: 3 },
    { id: 'CON.3', label: 'Datensicherungskonzept', pdf: 'CON_3_Datensicherungskonzept_Edition_2023.pdf', v: 3 },
    { id: 'CON.6', label: 'Löschen und Vernichten', pdf: 'CON_6_Loeschen_und_Vernichten_Edition_2023.pdf', v: 3 },
    { id: 'CON.7', label: 'Informationssicherheit auf Auslandsreisen', pdf: 'CON_7_Informationssicherheit_auf_Auslandsreisen_Edition_2023.pdf', v: 3 },
    { id: 'CON.8', label: 'Software-Entwicklung', pdf: 'CON_8_Software_Entwicklung_Edition_2023.pdf', v: 3 },
    { id: 'CON.9', label: 'Informationsaustausch', pdf: 'CON_9_Informationsaustausch_Edition_2023.pdf', v: 3 },
    { id: 'CON.10', label: 'Entwicklung von Webanwendungen', pdf: 'CON_10_Entwicklung_von_Webanwendungen_Edition_2023.pdf', v: 4 },
    { id: 'CON.11.1', label: 'Geheimschutz VS-NUR FÜR DEN DIENSTGEBRAUCH (VS-NfD)', pdf: 'CON_11_1_Geheimschutz_Edition_2023.pdf', v: 3 },
  ] },
  { group: 'BSI OPS: Betrieb', kurz: 'OPS', art: 'bsi', ordner: '04_OPS_Betrieb', items: [
    { id: 'OPS.1.1.1', label: 'Allgemeiner IT-Betrieb', pdf: 'OPS_1_1_1_Allgemeiner_IT_Betrieb_Edition_2023.pdf', v: 4 },
    { id: 'OPS.1.1.2', label: 'Ordnungsgemäße IT-Administration', pdf: 'OPS_1_1_2_Ordnungsgemaesse_IT_Administration_Edition_2023.pdf', v: 3 },
    { id: 'OPS.1.1.3', label: 'Patch- und Änderungsmanagement', pdf: 'OPS_1_1_3_Patch_und_Aenderungsmanagement_Edition_2023.pdf', v: 3 },
    { id: 'OPS.1.1.4', label: 'Schutz vor Schadprogrammen', pdf: 'OPS_1_1_4_Schutz_vor_Schadprogrammen_Edition_2023.pdf', v: 3 },
    { id: 'OPS.1.1.5', label: 'Protokollierung', pdf: 'OPS_1_1_5_Protokollierung_Edition_2023.pdf', v: 3 },
    { id: 'OPS.1.1.6', label: 'Software-Tests und -Freigaben', pdf: 'OPS_1_1_6_Software_Tests_und_Freigaben_Edition_2023.pdf', v: 3 },
    { id: 'OPS.1.1.7', label: 'Systemmanagement', pdf: 'OPS_1_1_7_Systemmanagement_Edition_2023.pdf', v: 4 },
    { id: 'OPS.1.2.2', label: 'Archivierung', pdf: 'OPS_1_2_2_Archivierung_Edition_2023.pdf', v: 3 },
    { id: 'OPS.1.2.4', label: 'Telearbeit', pdf: 'OPS_1_2_4_Telearbeit_Edition_2023.pdf', v: 3 },
    { id: 'OPS.1.2.5', label: 'Fernwartung', pdf: 'OPS_1_2_5_Fernwartung_Edition_2023.pdf', v: 3 },
    { id: 'OPS.1.2.6', label: 'NTP-Zeitsynchronisation', pdf: 'OPS_1_2_6_NTP_Zeitsynchronisation_Edition_2023.pdf', v: 3 },
    { id: 'OPS.2.2', label: 'Cloud-Nutzung', pdf: 'OPS_2_2_Cloud-Nutzung_Edition_2023.pdf', v: 3 },
    { id: 'OPS.2.3', label: 'Nutzung von Outsourcing', pdf: 'OPS_2_3_Nutzung_von_Outsourcing_Edition_2023.pdf', v: 4 },
    { id: 'OPS.3.2', label: 'Anbieten von Outsourcing', pdf: 'OPS_3_2_Anbieten_von_Outsourcing_Edition_2023.pdf', v: 4 },
  ] },
  { group: 'BSI DER: Detektion und Reaktion', kurz: 'DER', art: 'bsi', ordner: '05_DER_Detektion_und_Reaktion', items: [
    { id: 'DER.1', label: 'Detektion von sicherheitsrelevanten Ereignissen', pdf: 'DER_1_Detektion_von_sicherheitsrelevanten_Ereignissen_Edition_2023.pdf', v: 3 },
    { id: 'DER.2.1', label: 'Behandlung von Sicherheitsvorfällen', pdf: 'DER_2_1_Behandlung_von_Sicherheitsvorfaellen_Edition_2023.pdf', v: 3 },
    { id: 'DER.2.2', label: 'Vorsorge für die IT-Forensik', pdf: 'DER_2_2_Vorsorge_fuer_die_IT_Forensik_2023.pdf', v: 3 },
    { id: 'DER.2.3', label: 'Bereinigung weitreichender Sicherheitsvorfälle', pdf: 'DER_2_3_Bereinigung_weitreichender_Sicherheitsvorfaelle_Edition_2023.pdf', v: 3 },
    { id: 'DER.3.1', label: 'Audits und Revisionen', pdf: 'DER_3_1_Audits_und_Revisionen_Edition_2023.pdf', v: 3 },
    { id: 'DER.3.2', label: 'Revisionen auf Basis des Leitfadens IS-Revision', pdf: 'DER_3_2_Revisionen_auf_Basis_des_Leitfadens_IS_Revision_Edition_2023.pdf', v: 3 },
    { id: 'DER.4', label: 'Notfallmanagement', pdf: 'DER_4_Notfallmanagement_Edition_2023.pdf', v: 3 },
  ] },
  { group: 'BSI APP: Anwendungen', kurz: 'APP', art: 'bsi', ordner: '06_APP_Anwendungen', items: [
    { id: 'APP.1.1', label: 'Office-Produkte', pdf: 'APP_1_1_Office_Produkte_Edition_2023.pdf', v: 4 },
    { id: 'APP.1.2', label: 'Webbrowser', pdf: 'APP_1_2_Webbrowser_Edition_2023.pdf', v: 3 },
    { id: 'APP.1.4', label: 'Mobile Anwendungen (Apps)', pdf: 'APP_1_4_Mobile_Anwendungen_Edition_2023.pdf', v: 3 },
    { id: 'APP.2.1', label: 'Allgemeiner Verzeichnisdienst', pdf: 'APP_2_1_Allgemeiner_Verzeichnisdienst_Edition_2023.pdf', v: 3 },
    { id: 'APP.2.2', label: 'Active Directory Domain Services', pdf: 'APP_2_2_Active_Directory_Domain_Services_Edition_2023.pdf', v: 4 },
    { id: 'APP.2.3', label: 'OpenLDAP', pdf: 'APP_2_3_OpenLDAP_Edition_2023.pdf', v: 4 },
    { id: 'APP.3.1', label: 'Webanwendungen und Webservices', pdf: 'APP_3_1_Webanwendungen_und_Webservices_Edition_2023.pdf', v: 3 },
    { id: 'APP.3.2', label: 'Webserver', pdf: 'APP_3_2_Webserver_Edition_2023.pdf', v: 3 },
    { id: 'APP.3.3', label: 'Fileserver', pdf: 'APP_3_3_Fileserver_Edition_2023.pdf', v: 4 },
    { id: 'APP.3.4', label: 'Samba', pdf: 'APP_3_4_Samba_Edition_2023.pdf', v: 3 },
    { id: 'APP.3.6', label: 'DNS-Server', pdf: 'APP_3_6_DNS_Server_Edition_2023.pdf', v: 3 },
    { id: 'APP.4.2', label: 'SAP-ERP-System', pdf: 'APP_4_2_SAP_ERP_System_Edition_2023.pdf', v: 4 },
    { id: 'APP.4.3', label: 'Relationale Datenbanksysteme', pdf: 'APP_4_3_Relationale_Datenbanksysteme_Edition_2023.pdf', v: 3 },
    { id: 'APP.4.4', label: 'Kubernetes', pdf: 'APP_4_4_Kubernetes_Edition_2023.pdf', v: 4 },
    { id: 'APP.4.6', label: 'SAP ABAP-Programmierung', pdf: 'APP_4_6_SAP_ABAP_Programmierung_Edition_2023.pdf', v: 4 },
    { id: 'APP.5.2', label: 'Microsoft Exchange und Outlook', pdf: 'APP_5_2_Microsoft_Exchange_und_Outlook_Edition_2023.pdf', v: 3 },
    { id: 'APP.5.3', label: 'Allgemeiner E-Mail-Client und -Server', pdf: 'APP_5_3_Allgemeiner_E-Mail_Client_und_Server_Edition_2023.pdf', v: 3 },
    { id: 'APP.5.4', label: 'Unified Communications und Collaboration', pdf: 'APP_5_4_Unified_Communications_und_Collaboration_Edition_2023.pdf', v: 4 },
    { id: 'APP.6', label: 'Allgemeine Software', pdf: 'APP_6_Allgemeine_Software_Edition_2023.pdf', v: 3 },
    { id: 'APP.7', label: 'Entwicklung von Individualsoftware', pdf: 'APP_7_Entwicklung_von_Individualsoftware_Edition_2023.pdf', v: 3 },
  ] },
  { group: 'BSI SYS: IT-Systeme', kurz: 'SYS', art: 'bsi', ordner: '07_SYS_IT_Systeme', items: [
    { id: 'SYS.1.1', label: 'Allgemeiner Server', pdf: 'SYS_1_1_Allgemeiner_Server_Edition_2023.pdf', v: 3 },
    { id: 'SYS.1.2.2', label: 'Windows Server 2012', pdf: 'SYS_1_2_2_Windows_Server_2012_Edition_2023.pdf', v: 4 },
    { id: 'SYS.1.2.3', label: 'Windows Server', pdf: 'SYS_1_2_3_Windows_Server_Edition_2023.pdf', v: 5 },
    { id: 'SYS.1.3', label: 'Server unter Linux und Unix', pdf: 'SYS_1_3_Server_unter_Linux_und_Unix_Edition_2023.pdf', v: 3 },
    { id: 'SYS.1.5', label: 'Virtualisierung', pdf: 'SYS_1_5_Virtualisierung_Edition_2023.pdf', v: 3 },
    { id: 'SYS.1.6', label: 'Containerisierung', pdf: 'SYS_1_6_Containerisierung_Edition_2023.pdf', v: 4 },
    { id: 'SYS.1.7', label: 'IBM Z', pdf: 'SYS_1_7_IBM_Z_Edition_2023.pdf', v: 3 },
    { id: 'SYS.1.8', label: 'Speicherlösungen', pdf: 'SYS_1_8_Speicherloesungen_Edition_2023.pdf', v: 3 },
    { id: 'SYS.1.9', label: 'Terminalserver', pdf: 'SYS_1_9_Terminalserver_Edition_2023.pdf', v: 3 },
    { id: 'SYS.2.1', label: 'Allgemeiner Client', pdf: 'SYS_2_1_Allgemeiner_Client_Edition_2023.pdf', v: 3 },
    { id: 'SYS.2.2.3', label: 'Clients unter Windows', pdf: 'SYS_2_2_3_Clients_unter_Windows_Edition_2023.pdf', v: 5 },
    { id: 'SYS.2.3', label: 'Clients unter Linux und Unix', pdf: 'SYS_2_3_Clients_unter_Linux_und_Unix_Edition_2023.pdf', v: 3 },
    { id: 'SYS.2.4', label: 'Clients unter macOS', pdf: 'SYS_2_4_Clients_unter_macOS_Edition_2023.pdf', v: 3 },
    { id: 'SYS.2.5', label: 'Client-Virtualisierung', pdf: 'SYS_2_5_Client_Virtualisierung_Edition_2023.pdf', v: 2 },
    { id: 'SYS.2.6', label: 'Virtual Desktop Infrastructure', pdf: 'SYS_2_6_Virtual_Desktop_Infrastructure_Edition_2023.pdf', v: 2 },
    { id: 'SYS.3.1', label: 'Laptops', pdf: 'SYS_3_1_Laptops_Edition_2023.pdf', v: 3 },
    { id: 'SYS.3.2.1', label: 'Allgemeine Smartphones und Tablets', pdf: 'SYS_3_2_1_Allgemeine_Smartphones_und_Tablets_Edition_2023.pdf', v: 4 },
    { id: 'SYS.3.2.2', label: 'Mobile Device Management (MDM)', pdf: 'SYS_3_2_2_Mobile_Device_Management_Edition_2023.pdf', v: 4 },
    { id: 'SYS.3.2.3', label: 'iOS (for Enterprise)', pdf: 'SYS_3_2_3_iOS_for_Enterprise_2023.pdf', v: 4 },
    { id: 'SYS.3.2.4', label: 'Android', pdf: 'SYS_3_2_4_Android_Edition_2023.pdf', v: 3 },
    { id: 'SYS.3.3', label: 'Mobiltelefon', pdf: 'SYS_3_3_Mobiltelefon_Edition_2023.pdf', v: 3 },
    { id: 'SYS.4.1', label: 'Drucker, Kopierer und Multifunktionsgeräte', pdf: 'SYS_4_1_Drucker_Kopierer_und_Multifunktionsgeraete_Edition_2023.pdf', v: 3 },
    { id: 'SYS.4.3', label: 'Eingebettete Systeme', pdf: 'SYS_4_3_Eingebettete_Systeme_Edition_2023.pdf', v: 3 },
    { id: 'SYS.4.4', label: 'Allgemeines IoT-Gerät', pdf: 'SYS_4_4_Allgemeines_IoT_Geraet_Edition_2023.pdf', v: 3 },
    { id: 'SYS.4.5', label: 'Wechseldatenträger', pdf: 'SYS_4_5_Wechseldatentraeger_Edition_2023.pdf', v: 3 },
  ] },
  { group: 'BSI IND: Industrielle IT', kurz: 'IND', art: 'bsi', ordner: '08_IND_Industrielle_IT', items: [
    { id: 'IND.1', label: 'Prozessleit- und Automatisierungstechnik', pdf: 'IND_1_Prozessleit_und_Automatisierungstechnik_Edition_2023.pdf', v: 3 },
    { id: 'IND.2.1', label: 'Allgemeine ICS-Komponente', pdf: 'IND_2_1_Allgemeine_ICS_Komponente_Edition_2023.pdf', v: 3 },
    { id: 'IND.2.2', label: 'Speicherprogrammierbare Steuerung (SPS)', pdf: 'IND_2_2_Speicherprogrammierbare_Steuerung_Edition_2023.pdf', v: 3 },
    { id: 'IND.2.3', label: 'Sensoren und Aktoren', pdf: 'IND_2_3_Sensoren_und_Aktoren_Edition_2023.pdf', v: 3 },
    { id: 'IND.2.4', label: 'Maschine', pdf: 'IND_2_4_Maschine_Edition_2023.pdf', v: 3 },
    { id: 'IND.2.7', label: 'Safety Instrumented Systems', pdf: 'IND_2_7_Safety_Instrumented_Systems_Edition_2023.pdf', v: 3 },
    { id: 'IND.3.2', label: 'Fernwartung im industriellen Umfeld', pdf: 'IND_3_2_Fernwartung_im_industriellen_Umfeld_Edition_2023.pdf', v: 3 },
  ] },
  { group: 'BSI NET: Netze und Kommunikation', kurz: 'NET', art: 'bsi', ordner: '09_NET_Netze_und_Kommunikation', items: [
    { id: 'NET.1.1', label: 'Netzarchitektur und -design', pdf: 'NET_1_1_Netzarchitektur_und_design_Edition_2023.pdf', v: 3 },
    { id: 'NET.1.2', label: 'Netzmanagement', pdf: 'NET_1_2_Netzmanagement_Edition_2023.pdf', v: 3 },
    { id: 'NET.2.1', label: 'WLAN-Betrieb', pdf: 'NET_2_1_WLAN_Betrieb_Edition_2023.pdf', v: 3 },
    { id: 'NET.2.2', label: 'WLAN-Nutzung', pdf: 'NET_2_2_WLAN_Nutzung_Edition_2023.pdf', v: 3 },
    { id: 'NET.3.1', label: 'Router und Switches', pdf: 'NET_3_1_Router_und_Switches_Edition_2023.pdf', v: 3 },
    { id: 'NET.3.2', label: 'Firewall', pdf: 'NET_3_2_Firewall_Edition_2023.pdf', v: 4 },
    { id: 'NET.3.3', label: 'VPN', pdf: 'NET_3_3_VPN_Edition_2023.pdf', v: 3 },
    { id: 'NET.3.4', label: 'Network Access Control', pdf: 'NET_3_4_Network_Access_Control_Edition_2023.pdf', v: 3 },
    { id: 'NET.4.1', label: 'TK-Anlagen', pdf: 'NET_4_1_TK_Anlagen_Edition_2023.pdf', v: 4 },
    { id: 'NET.4.2', label: 'VoIP', pdf: 'NET_4_2_VoIP_Edition_2023.pdf', v: 4 },
    { id: 'NET.4.3', label: 'Faxgeräte und Faxserver', pdf: 'NET_4_3_Faxgeraete_und_Faxserver_Edition_2023.pdf', v: 4 },
  ] },
  { group: 'BSI INF: Infrastruktur', kurz: 'INF', art: 'bsi', ordner: '10_INF_Infrastruktur', items: [
    { id: 'INF.1', label: 'Allgemeines Gebäude', pdf: 'INF_1_Allgemeines_Gebaeude_Edition_2023.pdf', v: 3 },
    { id: 'INF.2', label: 'Rechenzentrum sowie Serverraum', pdf: 'INF_2_Rechenzentrum_sowie_Serverraum_Edition_2023.pdf', v: 3 },
    { id: 'INF.5', label: 'Raum sowie Schrank für technische Infrastruktur', pdf: 'INF_5_Raum_sowie_Schrank_fuer_technische_Infrastruktur_Edition_2023.pdf', v: 3 },
    { id: 'INF.6', label: 'Datenträgerarchiv', pdf: 'INF_6_Datentraegerarchiv_Edition_2023.pdf', v: 3 },
    { id: 'INF.7', label: 'Büroarbeitsplatz', pdf: 'INF_7_Bueroarbeitsplatz_Edition_2023.pdf', v: 3 },
    { id: 'INF.8', label: 'Häuslicher Arbeitsplatz', pdf: 'INF_8_Haeuslicher_Arbeitsplatz_Edition_2023.pdf', v: 3 },
    { id: 'INF.9', label: 'Mobiler Arbeitsplatz', pdf: 'INF_9_IT_Mobiler_Arbeitsplatz_Edition_2023.pdf', v: 3 },
    { id: 'INF.10', label: 'Besprechungs-, Veranstaltungs- und Schulungsraum', pdf: 'INF_10_Besprechungs_Veranstaltungs_und_Schulungsraeume_Edition_2023.pdf', v: 3 },
    { id: 'INF.11', label: 'Allgemeines Fahrzeug', pdf: 'INF_11_Allgemeines_Fahrzeug_2023.pdf', v: 3 },
    { id: 'INF.12', label: 'Verkabelung', pdf: 'INF_12_Verkabelung_2023.pdf', v: 3 },
    { id: 'INF.13', label: 'Technisches Gebäudemanagement', pdf: 'INF_13_Technisches_Gebaeudemanagement_Edition_2023.pdf', v: 3 },
    { id: 'INF.14', label: 'Gebäudeautomation', pdf: 'INF_14_Gebaeudeautomation_Edition_2023.pdf', v: 3 },
  ] },
];

/** Adresse des Bausteins beim BSI (PDF), '' bei unbekannter Kennung. */
function bsiBausteinUrl(id) {
  for (const g of BSI_GRUNDSCHUTZ) {
    const b = g.items.find(x => x.id === id);
    if (b) return BSI_PDF_ABLAGE + g.ordner + '/' + b.pdf + '?__blob=publicationFile&v=' + b.v;
  }
  return '';
}

/** Alles, was ein Regelwerk als Normbezug tragen kann: Normen, Recht und Grundschutz-Bausteine. */
const NORMEN_ALLE = NORMEN.concat(BSI_GRUNDSCHUTZ);

/* Flache Nachschlage-Tabellen: id → Label, id → Art, Set gültiger IDs. */
const NORMEN_LABEL = {};
const NORMEN_ART = {};
const NORMEN_IDS = new Set();
for (const g of NORMEN_ALLE) for (const it of g.items) {
  NORMEN_LABEL[it.id] = it.label;
  NORMEN_ART[it.id] = g.art || 'sonstige';
  NORMEN_IDS.add(it.id);
}

/** Der ISMS-Umfang: ISO 27001 und NIS2. Die Kennzahlen der Abdeckung rechnen
 *  nur hierüber – sonst fiele die ISO-Quote, weil Regelwerke aus Umwelt oder
 *  Steuern dazukommen, die mit dem ISMS nichts zu tun haben. */
const NORM_ISMS_ARTEN = ['klausel', 'annex', 'nis2'];

/** Art einer Control-ID ('sonstige' für Unbekanntes). */
function normArtVon(id) { return NORMEN_ART[id] || 'sonstige'; }

/** Alle IDs einer oder mehrerer Arten. */
function normIdsMitArt(...arten) {
  const wahl = new Set(arten.flat());
  return NORMEN_ALLE.filter(g => wahl.has(g.art)).flatMap(g => g.items.map(i => i.id));
}

/**
 * Wird über die Anwendbarkeit dieser Anforderung entschieden?
 * Nur bei Annex A: Die SoA nach 6.1.3 d) begründet Ein- und Ausschlüsse der
 * 93 Controls. Eine Klausel, ein Gesetz oder eine Verordnung ist nicht
 * „nicht anwendbar" – sie gilt.
 */
function normEntscheidbar(id) { return normArtVon(id) === 'annex'; }

/** Gruppe (Kurzname) zu einer Control-ID – für Heatmap-Einfärbung/Legende. */
function normGroupOf(id) {
  if (/^A\.5\./.test(id)) return 'A.5';
  if (/^A\.6\./.test(id)) return 'A.6';
  if (/^A\.7\./.test(id)) return 'A.7';
  if (/^A\.8\./.test(id)) return 'A.8';
  if (/^NIS2/.test(id))   return 'NIS2';
  if (/^BSIG-/.test(id))  return 'BSIG';
  if (/^(DSGVO|BDSG)-/.test(id)) return 'Datenschutz';
  if (/^KIVO-/.test(id))  return 'KI-VO';
  if (/^LKSG-/.test(id))  return 'LkSG';
  if (/^HINSCHG-/.test(id)) return 'HinSchG';
  if (/^(ISO45001|ARBSCHG|ARBMEDVV)-/.test(id)) return 'Arbeitsschutz';
  if (/^(ISO14001|ISO50001|ESRS|KRWG)-/.test(id)) return 'Umwelt';
  if (/^(AEUV|GWB|STGB|ISO37001|AWG|DUALUSE|GWG|AGG|DCGK)/.test(id)) return 'Recht';
  if (/^(AKTG|IDW|COSO|HGB)/.test(id)) return 'IKS';
  if (/^(ISMS|ORP|CON|OPS|DER|APP|SYS|IND|NET|INF)\.\d/.test(id)) return 'BSI';
  return 'Klausel';
}

/** Anzeigetext „ID — Label" (unbekannte IDs bleiben lesbar). */
function normLabel(id) { return NORMEN_LABEL[id] ? (id + ' (' + NORMEN_LABEL[id] + ')') : id; }

/* ═══════════════════════════════════════════════════
   Seed aus der Review-Mail – Ein-Klick-Vorbefüllung
═══════════════════════════════════════════════════ */
const NORMBEZUG_SEED = {
  leitlinie:        ['5.1', '5.2', '5.3', '10.1', '10.2', 'A.5.1', 'A.5.4', 'NIS2-20', 'NIS2-21.2a'],
  auditmanagement:  ['9.2', '10.1', '10.2', '9.1', 'A.5.35', 'A.5.36', 'A.5.31', 'A.5.22', 'A.6.6', 'A.5.34', 'A.8.8', 'NIS2-21.2f'],
  zieleplanung:     ['6.2', '6.1', '9.1', '9.3', '5.2', '10.1', 'A.5.1', 'NIS2-20', 'NIS2-21.2f'],
  changemanagement: ['A.8.32', '6.3', 'A.8.9', 'A.5.37', 'A.8.8', 'A.5.24', 'A.5.36', 'NIS2-21.2e'],
  verhaltenskodex:  ['A.5.1', 'A.5.4', 'A.5.10', 'A.5.31', 'A.5.34', 'A.6.2', 'A.6.4', 'A.6.6', 'A.6.8', 'A.5.24', 'NIS2-21.2g', 'NIS2-21.2i'],
};

/** Passt der Titel einer Richtlinie zu einem Seed? → Liste der Control-IDs (Kopie) oder null. */
function normbezugSeedFor(title) {
  const t = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  let key = null;
  if (t.includes('leitlinie')) key = 'leitlinie';
  else if (t.includes('audit')) key = 'auditmanagement';
  else if (t.includes('ziele')) key = 'zieleplanung';
  else if (t.includes('change')) key = 'changemanagement';
  else if (t.includes('verhaltenskodex') || t.includes('scopedokument') || t.includes('sicherheitsvorf')) key = 'verhaltenskodex';
  return key ? NORMBEZUG_SEED[key].slice() : null;
}

/* Node-Export nur für Tests (im Browser wirkungslos). */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { NORMEN, NORMEN_LABEL, NORMEN_ART, NORMEN_IDS, NORM_ISMS_ARTEN,
    BSI_GRUNDSCHUTZ, BSI_EDITION, BSI_UEBERSICHT, NORMEN_ALLE, bsiBausteinUrl,
    normGroupOf, normLabel, normArtVon, normIdsMitArt, normEntscheidbar,
    NORMBEZUG_SEED, normbezugSeedFor };
}
