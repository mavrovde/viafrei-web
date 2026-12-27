/**
 * The credits ids that were live before the News page existed (#588, 2.0.0):
 * they shipped without an entry, and listing them all as "new" would be untrue.
 * An id that is in neither this list nor an entry's `credits` is FLAGGED by
 * `test/news.test.ts`, and `scripts/news-draft.ts` drafts its entry.
 */
export const CREDITS_BEFORE_NEWS: readonly string[] = [
  "autobahn", "delfi_rt_tu", "vbb_rt", "delfi_rt_sa", "delfi_siri_sx", "delfi_siri_et", "delfi_static", "tankerkoenig", "db_timetables", "db_stada",
  "db_fasta", "dwd", "geonames", "bkg_gvisys", "delfi_zhv", "osm", "mobilithek_nms_events", "mobilithek_roadworks_bast",
  "mobilithek_roadworks_ald_ni", "mobilithek_traffic_bw", "mobilithek_traffic_berlin", "mobilithek_traffic_koeln_events", "mobilithek_traffic_sh",
  "mobilithek_traffic_hannover", "mobilithek_roadworks_ald_sn", "mobilithek_roadworks_ald_th", "polizei_hamburg_lms",
  "mobilithek_truckpark_static_geonutzv", "mobilithek_afir_ecomovement", "mobilithek_afir_enbw_stat", "mobilithek_afir_tesla_dyn",
  "mobilithek_afir_vw_dyn", "mobilithek_afir_tesla_stat", "mobilithek_afir_vw_stat", "mobilithek_afir_enbw_dyn", "mobilithek_afir_ecomovement_dyn",
  "mobilithek_afir_eclearing_stat", "mobilithek_afir_eclearing_dyn", "bnetza_lsr", "ocpdb_chargecloud", "ocpdb_taubert",
  "mobilithek_openstation_netex", "mobilithek_openstation_siri_fm", "mobilithek_park_koeln_dyn", "mobilithek_park_nrw_parken",
  "mobilithek_park_christophorus", "mobilithek_park_christophorus_occ", "mobilithek_park_bosch_dyn", "mobilithek_park_trucklounge",
  "mobilithek_park_trucklounge_occ", "mobilithek_park_nrw_pr", "mobilithek_park_bosch_static", "mobilithek_park_koeln_static", "hamburg_park_ride",
  "hamburg_parkhaeuser", "muenster_pls", "mobilithek_park_wuppertal_dyn", "mobilithek_park_dortmund_static", "dortmund_parkhauser",
  "leipzig_pr_belegung", "leipzig_pr_standorte", "gbfs_nextbike", "gbfs_donkey", "kvb_lifts", "viafrei_rules", "viafrei_watch",
];
