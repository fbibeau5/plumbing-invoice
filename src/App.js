import React, { useState, useRef, useCallback, useEffect } from "react";
import ShoppingList from "./ShoppingList";
import AgendaList from "./AgendaList";
import { SupplierSuggest, useAllSupplierItems } from './SupplierToCatalog';
import LinkToEvent from './LinkToEvent';
import ToInvoice from "./ToInvoice";
import TodayCard from "./TodayCard";
import OrderList from "./OrderList";
import { MailCard, AssistantChat } from "./Assistant";
import BottomNav, { NavIcon } from "./BottomNav";
import SheetHost from "./ProductSheet";
import { ProdIcon } from "./productIcons";
import { openProductSheet } from "./sheetBus";
import AddressInput from "./AddressInput";
import { eventDays, dayLabel, isMultiDay, multiDaySlots, multiDayBars } from "./multiDay";
import TimeClock from "./TimeClock";
import JobCosts, { EventSelect, refreshJobCosts } from './JobCosts';
import ArriveAssistant, { PushToggle, registerSW } from "./ArriveAssistant";
import ScheduleLog from "./ScheduleLog";
import Palmares from "./Palmares";
import DayModal from './DayModal';
import { swipeProps } from './swipe';
import MatAlerts, { alertMark } from './MatAlerts';
import { EV_TYPES, typeOf, evColor, EvLegend } from './evTypes';
import { WhoPrompt, getWho } from "./Identity";
import { findOverlaps, fmtTime } from "./overlap";
import SupplierRefs, { useSupplierIndex, gapOf, GapBanner, GapPage } from "./SupplierRefs";
import StockDeduct from "./StockDeduct";
import EventExtras from "./EventExtras";
import CatalogueFournisseurs from "./CatalogueFournisseurs";
import Login, { AccountMenu } from "./Login";
import { ringInfo, ringPrices } from "./rings";
import { loadHdRefs } from "./hdRef";
import { currentLists, supersededIds, headOf, verOf, chainOf } from "./listVersions";
import QuoteButton from "./QuoteButton";
import InvoicePdfButton from "./invoicePdf";
import { CatalogSections, SharedSearch, SupplierGroup, searchSupplierRows, wordsOf, hasAllWords } from "./CatalogSections";
// Brouillon de la liste en cours (sauvegarde automatique sur l'appareil): restauré au démarrage, effacé par « Nouvelle facture »
const DRAFT_KEY = 'invoiceDraft_v1';
const draft0 = (() => { try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); return d && Array.isArray(d.items) && d.items.length ? d : null; } catch (e) { return null; } })();

const Achats = React.lazy(() => import("./Achats")); // chargé à l'ouverture de l'onglet (démarrage plus rapide)
const Stock = React.lazy(() => import("./Stock")); // chargé à l'ouverture de l'onglet (démarrage plus rapide)
const Finances = React.lazy(() => import("./Finances")); // chargé à l'ouverture de l'onglet (démarrage plus rapide)

// Si le serveur répond « non connecté » (session expirée), on revient à l'écran de connexion
if (typeof window !== 'undefined' && !window.__plombFetch) {
  window.__plombFetch = true;
  const _fetch = window.fetch.bind(window);
  window.fetch = (input, init) => _fetch(input, init).then((res) => {
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (res.status === 401 && url.startsWith('/api/') && !url.includes('auth=')) window.dispatchEvent(new Event('plomb-unauth'));
    } catch (e) { /* ignore */ }
    return res;
  });
}

const PRODUCTS = {"1001":{"code":1001,"dim":"1.5","name":"Coupling","cost":1,"sell":1.43,"category":"ROUGH ABS"},"1002":{"code":1002,"dim":"1.5","name":"Coude 90","cost":1.21,"sell":1.73,"category":"ROUGH ABS"},"1003":{"code":1003,"dim":"1.5","name":"Coude 45","cost":1,"sell":1.43,"category":"ROUGH ABS"},"1004":{"code":1004,"dim":"1.5","name":"Coude 22.5","cost":1.75,"sell":2.5,"category":"ROUGH ABS"},"1005":{"code":1005,"dim":"1.5","name":"Bushing Reduit 2x 1 1/2","cost":2,"sell":2.86,"category":"ROUGH ABS"},"1006":{"code":1006,"dim":"1.5","name":"Coupling Reduit 2x1 1/2","cost":3,"sell":4.29,"category":"ROUGH ABS"},"1007":{"code":1007,"dim":"1.5","name":"P-Trap Collée","cost":5,"sell":7.14,"category":"ROUGH ABS"},"1008":{"code":1008,"dim":"1.5","name":"Cap Solide","cost":4,"sell":5.71,"category":"ROUGH ABS"},"1009":{"code":1009,"dim":"1.5","name":"Adapteur femelle","cost":3,"sell":4.29,"category":"ROUGH ABS"},"1010":{"code":1010,"dim":"1.5","name":"Adapteur male","cost":2.5,"sell":3.57,"category":"ROUGH ABS"},"1011":{"code":1011,"dim":"1.5","name":"Clapet","cost":30,"sell":42.86,"category":"ROUGH ABS"},"1012":{"code":1012,"dim":"1.5","name":"TY","cost":2,"sell":2.86,"category":"ROUGH ABS"},"1013":{"code":1013,"dim":"1.5","name":"Y","cost":2,"sell":2.86,"category":"ROUGH ABS"},"1014":{"code":1014,"dim":"1.5","name":"Longueur 12'","cost":23.19,"sell":33.13,"category":"ROUGH ABS"},"1015":{"code":1015,"dim":"2","name":"Coupling","cost":1.15,"sell":1.64,"category":"ROUGH ABS"},"1016":{"code":1016,"dim":"2","name":"Coude 90","cost":2,"sell":2.86,"category":"ROUGH ABS"},"1017":{"code":1017,"dim":"2","name":"Coude 45","cost":2,"sell":2.86,"category":"ROUGH ABS"},"1018":{"code":1018,"dim":"2","name":"Coude 22.5","cost":3,"sell":4.29,"category":"ROUGH ABS"},"1019":{"code":1019,"dim":"2","name":"P-Trap Collée","cost":10,"sell":14.29,"category":"ROUGH ABS"},"1020":{"code":1020,"dim":"2","name":"Cap Solide","cost":2.2,"sell":3.14,"category":"ROUGH ABS"},"1021":{"code":1021,"dim":"2","name":"Clean-out","cost":4,"sell":5.71,"category":"ROUGH ABS"},"1022":{"code":1022,"dim":"2","name":"Y 2\"","cost":3.9,"sell":5.57,"category":"ROUGH ABS"},"1023":{"code":1023,"dim":"2","name":"Y 2x2x1 1/2","cost":3.66,"sell":5.23,"category":"ROUGH ABS"},"1024":{"code":1024,"dim":"2","name":"Y 2x1 1/2x 1 1/2","cost":4.98,"sell":7.11,"category":"ROUGH ABS"},"1025":{"code":1025,"dim":"2","name":"TY 2\"","cost":4,"sell":5.71,"category":"ROUGH ABS"},"1026":{"code":1026,"dim":"2","name":"TY 2x2x1 1/2","cost":3.75,"sell":5.36,"category":"ROUGH ABS"},"1027":{"code":1027,"dim":"2","name":"TY 2x 1 1/2 x 1 1/2","cost":5,"sell":7.14,"category":"ROUGH ABS"},"1028":{"code":1028,"dim":"2","name":"Clapet","cost":32.5,"sell":46.43,"category":"ROUGH ABS"},"1029":{"code":1029,"dim":"2","name":"Longueur 12'","cost":32,"sell":45.71,"category":"ROUGH ABS"},"1030":{"code":1030,"dim":"2","name":"Drain douche standard","cost":12.5,"sell":17.86,"category":"ROUGH ABS"},"1031":{"code":1031,"dim":"2","name":"Drain douche Sous-Sol","cost":8.9,"sell":12.71,"category":"ROUGH ABS"},"1032":{"code":1032,"dim":"2","name":"Vent Auto","cost":21,"sell":30,"category":"ROUGH ABS"},"1033":{"code":1033,"dim":"3","name":"Coupling","cost":2.5,"sell":3.57,"category":"ROUGH ABS"},"1034":{"code":1034,"dim":"3","name":"Coude 90","cost":4.53,"sell":6.47,"category":"ROUGH ABS"},"1035":{"code":1035,"dim":"3","name":"Coude 45","cost":4,"sell":5.71,"category":"ROUGH ABS"},"1036":{"code":1036,"dim":"3","name":"Coude 22.5","cost":6,"sell":8.57,"category":"ROUGH ABS"},"1037":{"code":1037,"dim":"3","name":"P-Trap Collée","cost":25,"sell":35.71,"category":"ROUGH ABS"},"1038":{"code":1038,"dim":"3","name":"Cap Solide","cost":9,"sell":12.86,"category":"ROUGH ABS"},"1039":{"code":1039,"dim":"3","name":"Clean-Out","cost":15,"sell":21.43,"category":"ROUGH ABS"},"1040":{"code":1040,"dim":"3","name":"Y 3","cost":7.5,"sell":10.71,"category":"ROUGH ABS"},"1041":{"code":1041,"dim":"3","name":"Y 3x2","cost":7,"sell":10,"category":"ROUGH ABS"},"1042":{"code":1042,"dim":"3","name":"Y 3x1 1/2","cost":6,"sell":8.57,"category":"ROUGH ABS"},"1043":{"code":1043,"dim":"3","name":"TY 3x 1 1/2","cost":6,"sell":8.57,"category":"ROUGH ABS"},"1044":{"code":1044,"dim":"3","name":"TY 3x2","cost":11,"sell":15.71,"category":"ROUGH ABS"},"1045":{"code":1045,"dim":"3","name":"TY 3","cost":8,"sell":11.43,"category":"ROUGH ABS"},"1046":{"code":1046,"dim":"3","name":"Clapet","cost":32,"sell":45.71,"category":"ROUGH ABS"},"1047":{"code":1047,"dim":"3","name":"Longueur 12'","cost":69.46,"sell":99.23,"category":"ROUGH ABS"},"1048":{"code":1048,"dim":"n/a","name":"Flange standard","cost":8.5,"sell":12.14,"category":"ROUGH ABS"},"1049":{"code":1049,"dim":"n/a","name":"Flange fit","cost":8.5,"sell":12.14,"category":"ROUGH ABS"},"1050":{"code":1050,"dim":"n/a","name":"Plomb de toilette 4x3x10","cost":43,"sell":61.43,"category":"ROUGH ABS"},"1051":{"code":1051,"dim":"2","name":"Boite Laveuse","cost":50,"sell":71.43,"category":"ROUGH ABS"},"1052":{"code":1052,"dim":"2","name":"Boite Laveuse Antibélier","cost":70,"sell":100,"category":"ROUGH ABS"},"1053":{"code":1053,"dim":"1.5","name":"Drain Bain autoportant 123","cost":140,"sell":164.71,"category":"FINITION"},"1054":{"code":1054,"dim":"ABS 4\"","name":"Coupling","cost":5,"sell":7.14,"category":"ROUGH ABS"},"1055":{"code":1055,"dim":"ABS 4\"","name":"Coude 90","cost":11.5,"sell":16.43,"category":"ROUGH ABS"},"1056":{"code":1056,"dim":"ABS 4\"","name":"Coude 45","cost":10,"sell":14.29,"category":"ROUGH ABS"},"1057":{"code":1057,"dim":"ABS 4\"","name":"Coude 22.5","cost":12,"sell":17.14,"category":"ROUGH ABS"},"1058":{"code":1058,"dim":"ABS 4\"","name":"Y","cost":22,"sell":31.43,"category":"ROUGH ABS"},"1059":{"code":1059,"dim":"ABS 4\"","name":"TY","cost":21,"sell":30,"category":"ROUGH ABS"},"1060":{"code":1060,"dim":"ABS 4\"","name":"TY 4X3","cost":21,"sell":30,"category":"ROUGH ABS"},"1061":{"code":1061,"dim":"ABS 4\"","name":"Y 4x2","cost":16,"sell":22.86,"category":"ROUGH ABS"},"1062":{"code":1062,"dim":"ABS 4\"","name":"Y 4x4x3","cost":18,"sell":25.71,"category":"ROUGH ABS"},"1063":{"code":1063,"dim":"ABS 4\"","name":"4X3 Bushin","cost":10,"sell":14.29,"category":"ROUGH ABS"},"1064":{"code":1064,"dim":"ABS 4\"","name":"Tuyau 12'","cost":96,"sell":137.14,"category":"ROUGH ABS"},"1067":{"code":1067,"dim":"1.5","name":"Fernco","cost":10,"sell":12.5,"category":"FOND DE TERRE"},"1068":{"code":1068,"dim":"2","name":"Fernco","cost":15,"sell":18.75,"category":"FOND DE TERRE"},"1069":{"code":1069,"dim":"3","name":"Fernco","cost":20,"sell":25,"category":"FOND DE TERRE"},"1070":{"code":1070,"dim":"4","name":"Fernco","cost":25,"sell":31.25,"category":"FOND DE TERRE"},"1071":{"code":1071,"dim":"5x4","name":"Fernco","cost":30,"sell":37.5,"category":"FOND DE TERRE"},"1072":{"code":1072,"dim":"6x4","name":"Fernco","cost":35,"sell":43.75,"category":"FOND DE TERRE"},"1078":{"code":1078,"dim":"n/a","name":"Laine isolante tuyauterie 12pox48po","cost":5,"sell":7.14,"category":"ROUGH ABS"},"1079":{"code":1079,"dim":"n/a","name":"Braquette Metallique Ajustable","cost":15,"sell":21.43,"category":"ROUGH ABS"},"1080":{"code":1080,"dim":"n/a","name":"Roulette Feuillard","cost":8,"sell":11.43,"category":"ROUGH ABS"},"1081":{"code":1081,"dim":"n/a","name":"Canne Urethane","cost":12,"sell":17.14,"category":"ROUGH ABS"},"1082":{"code":1082,"dim":"n/a","name":"Gros Tube PL","cost":19,"sell":27.14,"category":"ROUGH ABS"},"1083":{"code":1083,"dim":"1.5","name":"Overflow Bain Canplas","cost":30,"sell":42.86,"category":"ROUGH ABS"},"1084":{"code":1084,"dim":"1.5","name":"Overflow Bain Rubi","cost":60,"sell":70.59,"category":"FINITION"},"1085":{"code":1085,"dim":"ABS 4\"","name":"Regard de nettoyage","cost":20,"sell":28.57,"category":"ROUGH ABS"},"1086":{"code":1086,"dim":"3","name":"Clapet Compression Rubber","cost":25,"sell":29.41,"category":"FINITION"},"1087":{"code":1087,"dim":"4","name":"Clapet Compression Rubber","cost":30,"sell":35.29,"category":"FINITION"},"2001":{"code":2001,"dim":"Demi","name":"Coude 90","cost":2.5,"sell":3.57,"category":"ROUGH PEX"},"2002":{"code":2002,"dim":"Demi","name":"T","cost":2.5,"sell":3.57,"category":"ROUGH PEX"},"2003":{"code":2003,"dim":"Demi","name":"Coupling","cost":1.15,"sell":1.64,"category":"ROUGH PEX"},"2004":{"code":2004,"dim":"Demi","name":"Cap","cost":0.75,"sell":1.07,"category":"ROUGH PEX"},"2005":{"code":2005,"dim":"Demi","name":"Coude Oreille","cost":5.15,"sell":7.36,"category":"ROUGH PEX"},"2006":{"code":2006,"dim":"Demi","name":"Adapteur Mâle","cost":2.25,"sell":3.21,"category":"ROUGH PEX"},"2007":{"code":2007,"dim":"Demi","name":"Adapteur Femelle","cost":1.75,"sell":2.5,"category":"ROUGH PEX"},"2008":{"code":2008,"dim":"Demi","name":"Adapteur soudé","cost":1,"sell":1.43,"category":"ROUGH PEX"},"2009":{"code":2009,"dim":"Demi","name":"Adapt. Chauffe-eau","cost":3.9,"sell":5.57,"category":"ROUGH PEX"},"2010":{"code":2010,"dim":"Demi","name":"Bague","cost":0.25,"sell":0.36,"category":"ROUGH PEX"},"2011":{"code":2011,"dim":"Demi","name":"J-Clip","cost":0.16,"sell":0.23,"category":"ROUGH PEX"},"2012":{"code":2012,"dim":"Demi","name":"Ball Valve","cost":12,"sell":17.14,"category":"ROUGH PEX"},"2013":{"code":2013,"dim":"Demi","name":"Tuyau 10'","cost":5,"sell":7.14,"category":"ROUGH PEX"},"2014":{"code":2014,"dim":"Trois-Quart","name":"Coude 90","cost":2.5,"sell":3.57,"category":"ROUGH PEX"},"2015":{"code":2015,"dim":"Trois-Quart","name":"T","cost":2.75,"sell":3.93,"category":"ROUGH PEX"},"2016":{"code":2016,"dim":"Trois-Quart","name":"T 3/4 x 1/2","cost":2.95,"sell":4.21,"category":"ROUGH PEX"},"2017":{"code":2017,"dim":"Trois-Quart","name":"T 3/4 X 1/2 X 1/2","cost":3.75,"sell":5.36,"category":"ROUGH PEX"},"2018":{"code":2018,"dim":"Trois-Quart","name":"Coupling","cost":1.75,"sell":2.5,"category":"ROUGH PEX"},"2019":{"code":2019,"dim":"Trois-Quart","name":"Cap","cost":1.75,"sell":2.5,"category":"ROUGH PEX"},"2020":{"code":2020,"dim":"Trois-Quart","name":"Reduit 3/4 x 1/2","cost":1.9,"sell":2.71,"category":"ROUGH PEX"},"2021":{"code":2021,"dim":"Trois-Quart","name":"Adapt. Chauffe-eau","cost":5,"sell":7.14,"category":"ROUGH PEX"},"2022":{"code":2022,"dim":"Trois-Quart","name":"Bague","cost":0.3,"sell":0.43,"category":"ROUGH PEX"},"2023":{"code":2023,"dim":"Trois-Quart","name":"J-Clip","cost":0.3,"sell":0.43,"category":"ROUGH PEX"},"2024":{"code":2024,"dim":"Trois-Quart","name":"Ball Valve","cost":13.5,"sell":19.29,"category":"ROUGH PEX"},"2025":{"code":2025,"dim":"Trois-Quart","name":"Adapt. Soudé","cost":2.5,"sell":3.57,"category":"ROUGH PEX"},"2026":{"code":2026,"dim":"Trois-Quart","name":"Tuyau 10'","cost":7,"sell":10,"category":"ROUGH PEX"},"2027":{"code":2027,"dim":"n/a","name":"Boite Valve Eau Frigo","cost":40,"sell":57.14,"category":"ROUGH PEX"},"2028":{"code":2028,"dim":"n/a","name":"Sortie eau ball valve","cost":45,"sell":64.29,"category":"ROUGH PEX"},"2029":{"code":2029,"dim":"n/a","name":"Sortie eau regulière","cost":28,"sell":40,"category":"ROUGH PEX"},"2030":{"code":2030,"dim":"Demi","name":"Coude 90 UPONOR","cost":2,"sell":2.86,"category":"ROUGH UPONOR"},"2031":{"code":2031,"dim":"Demi","name":"T UPONOR","cost":2.5,"sell":3.57,"category":"ROUGH UPONOR"},"2032":{"code":2032,"dim":"Demi","name":"Coupling UPONOR","cost":1.75,"sell":2.5,"category":"ROUGH UPONOR"},"2033":{"code":2033,"dim":"Demi","name":"Cap UPONOR","cost":1.2,"sell":1.71,"category":"ROUGH UPONOR"},"2034":{"code":2034,"dim":"Demi","name":"Coude Oreille UPONOR","cost":13.5,"sell":19.29,"category":"ROUGH UPONOR"},"2035":{"code":2035,"dim":"Demi","name":"Adapteur Mâle UPONOR","cost":5.12,"sell":7.31,"category":"ROUGH UPONOR"},"2036":{"code":2036,"dim":"Demi","name":"Adapteur Femelle UPONOR","cost":11.7,"sell":16.71,"category":"ROUGH UPONOR"},"2037":{"code":2037,"dim":"Demi","name":"Adapteur soudé UPONOR","cost":4,"sell":5.71,"category":"ROUGH UPONOR"},"2038":{"code":2038,"dim":"Demi","name":"Adapt. Chauffe-eau UPONOR","cost":16,"sell":22.86,"category":"ROUGH UPONOR"},"2039":{"code":2039,"dim":"Demi","name":"Bague UPONOR","cost":0.5,"sell":0.71,"category":"ROUGH UPONOR"},"2040":{"code":2040,"dim":"Demi","name":"Ball Valve UPONOR","cost":11,"sell":15.71,"category":"ROUGH UPONOR"},"2041":{"code":2041,"dim":"Demi","name":"Tuyau 20' UPONOR","cost":11,"sell":15.71,"category":"ROUGH UPONOR"},"2042":{"code":2042,"dim":"Trois-Quart","name":"Coude 90 UPONOR","cost":3.75,"sell":5.36,"category":"ROUGH UPONOR"},"2043":{"code":2043,"dim":"Trois-Quart","name":"T UPONOR","cost":5,"sell":7.14,"category":"ROUGH UPONOR"},"2044":{"code":2044,"dim":"Trois-Quart","name":"T 3/4 x 1/2 UPONOR","cost":4,"sell":5.71,"category":"ROUGH UPONOR"},"2045":{"code":2045,"dim":"Trois-Quart","name":"T 3/4 X 1/2 X 1/2 UPONOR","cost":3.5,"sell":5,"category":"ROUGH UPONOR"},"2046":{"code":2046,"dim":"Trois-Quart","name":"Coupling UPONOR","cost":2.5,"sell":3.57,"category":"ROUGH UPONOR"},"2047":{"code":2047,"dim":"Trois-Quart","name":"Cap UPONOR","cost":2,"sell":2.86,"category":"ROUGH UPONOR"},"2048":{"code":2048,"dim":"Trois-Quart","name":"Reduit 3/4 x 1/2 UPONOR","cost":5.5,"sell":7.86,"category":"ROUGH UPONOR"},"2049":{"code":2049,"dim":"Trois-Quart","name":"Adapt. Chauffe-eau UPONOR","cost":12,"sell":17.14,"category":"ROUGH UPONOR"},"2050":{"code":2050,"dim":"Trois-Quart","name":"Bague UPONOR","cost":0.5,"sell":0.71,"category":"ROUGH UPONOR"},"2051":{"code":2051,"dim":"Trois-Quart","name":"Ball Valve UPONOR","cost":20,"sell":28.57,"category":"ROUGH UPONOR"},"2052":{"code":2052,"dim":"Trois-Quart","name":"Adapt. Soudé UPONOR","cost":8.8,"sell":12.57,"category":"ROUGH UPONOR"},"2053":{"code":2053,"dim":"Trois-Quart","name":"Tuyau 20' UPONOR","cost":23.38,"sell":33.4,"category":"ROUGH UPONOR"},"2054":{"code":2054,"dim":"POUCE","name":"Coude 90 UPONOR","cost":7.25,"sell":10.36,"category":"ROUGH UPONOR"},"2055":{"code":2055,"dim":"POUCE","name":"T UPONOR","cost":10.75,"sell":15.36,"category":"ROUGH UPONOR"},"2056":{"code":2056,"dim":"POUCE","name":"T 1 x 1 x 3/4 UPONOR","cost":10.25,"sell":14.64,"category":"ROUGH UPONOR"},"2057":{"code":2057,"dim":"POUCE","name":"T 1 x 3/4 x 3/4 UPONOR","cost":10,"sell":14.29,"category":"ROUGH UPONOR"},"2058":{"code":2058,"dim":"POUCE","name":"Coupling UPONOR","cost":4,"sell":5.71,"category":"ROUGH UPONOR"},"2059":{"code":2059,"dim":"POUCE","name":"Cap UPONOR","cost":3.5,"sell":5,"category":"ROUGH UPONOR"},"2060":{"code":2060,"dim":"POUCE","name":"Reduit 1  x 3/4 UPONOR","cost":7.5,"sell":10.71,"category":"ROUGH UPONOR"},"2061":{"code":2061,"dim":"POUCE","name":"Adapteur Femelle UPONOR","cost":25,"sell":35.71,"category":"ROUGH UPONOR"},"2062":{"code":2062,"dim":"POUCE","name":"Bague UPONOR","cost":1.41,"sell":2.01,"category":"ROUGH UPONOR"},"2063":{"code":2063,"dim":"POUCE","name":"J-Clip UPONOR","cost":0.25,"sell":0.36,"category":"ROUGH UPONOR"},"2064":{"code":2064,"dim":"POUCE","name":"Ball Valve UPONOR","cost":25,"sell":35.71,"category":"ROUGH UPONOR"},"2065":{"code":2065,"dim":"POUCE","name":"Adapt. Soudé UPONOR","cost":14,"sell":20,"category":"ROUGH UPONOR"},"2066":{"code":2066,"dim":"POUCE","name":"Adapteur Mâle UPONOR","cost":25,"sell":35.71,"category":"ROUGH UPONOR"},"2067":{"code":2067,"dim":"POUCE","name":"Tuyau 20' UPONOR","cost":38,"sell":54.29,"category":"ROUGH UPONOR"},"2068":{"code":2068,"dim":"Demi","name":"Coude 90 PROPRESS","cost":5,"sell":7.14,"category":"ROUGH PROPRESS"},"2069":{"code":2069,"dim":"Demi","name":"T PROPRESS","cost":7,"sell":10,"category":"ROUGH PROPRESS"},"2071":{"code":2071,"dim":"Demi","name":"Coupling PROPRESS","cost":4,"sell":5.71,"category":"ROUGH PROPRESS"},"2072":{"code":2072,"dim":"Demi","name":"Cap PROPRESS","cost":7,"sell":10,"category":"ROUGH PROPRESS"},"2073":{"code":2073,"dim":"Demi","name":"Coude Oreille PROPRESS","cost":15,"sell":21.43,"category":"ROUGH PROPRESS"},"2074":{"code":2074,"dim":"Demi","name":"Adapteur Mâle PROPRESS","cost":6,"sell":8.57,"category":"ROUGH PROPRESS"},"2075":{"code":2075,"dim":"Demi","name":"Adapteur Femelle PROPRESS","cost":9,"sell":12.86,"category":"ROUGH PROPRESS"},"2076":{"code":2076,"dim":"Demi","name":"Adapteur PEX x PROPRESS","cost":13,"sell":18.57,"category":"ROUGH PROPRESS"},"2077":{"code":2077,"dim":"Demi","name":"Adapt. Chauffe-eau PROPRESS","cost":19,"sell":27.14,"category":"ROUGH PROPRESS"},"2078":{"code":2078,"dim":"Demi","name":"Adapt UPONORxPROPRESS","cost":10,"sell":14.29,"category":"ROUGH PROPRESS"},"2079":{"code":2079,"dim":"Demi","name":"Support Cloué COP","cost":0.3,"sell":0.43,"category":"ROUGH PROPRESS"},"2080":{"code":2080,"dim":"Demi","name":"Ball Valve PROPRESS","cost":25,"sell":35.71,"category":"ROUGH PROPRESS"},"2081":{"code":2081,"dim":"Demi","name":"Tuyau 10' COP","cost":25.16,"sell":35.94,"category":"ROUGH PROPRESS"},"2082":{"code":2082,"dim":"Trois-Quart","name":"Coude 90 PROPRESS","cost":7.25,"sell":10.36,"category":"ROUGH PROPRESS"},"2083":{"code":2083,"dim":"Trois-Quart","name":"T PROPRESS","cost":12,"sell":17.14,"category":"ROUGH PROPRESS"},"2084":{"code":2084,"dim":"Trois-Quart","name":"T 3/4 x 1/2 PROPRESS","cost":11,"sell":15.71,"category":"ROUGH PROPRESS"},"2085":{"code":2085,"dim":"Trois-Quart","name":"T 3/4 X 1/2 X 1/2 PROPRESS","cost":10.25,"sell":14.64,"category":"ROUGH PROPRESS"},"2086":{"code":2086,"dim":"Trois-Quart","name":"Coupling PROPRESS","cost":6,"sell":8.57,"category":"ROUGH PROPRESS"},"2087":{"code":2087,"dim":"Trois-Quart","name":"Cap PROPRESS","cost":11.75,"sell":16.79,"category":"ROUGH PROPRESS"},"2088":{"code":2088,"dim":"Trois-Quart","name":"Reduit 3/4 x 1/2 PROPRESS","cost":5,"sell":7.14,"category":"ROUGH PROPRESS"},"2089":{"code":2089,"dim":"Trois-Quart","name":"Adapt. Chauffe-eau PROPRESS","cost":16,"sell":22.86,"category":"ROUGH PROPRESS"},"2090":{"code":2090,"dim":"Trois-Quart","name":"Ball Valve PROPRESS","cost":30,"sell":42.86,"category":"ROUGH PROPRESS"},"2091":{"code":2091,"dim":"Trois-Quart","name":"Adapt. UPONORxPROPRESS","cost":12,"sell":17.14,"category":"ROUGH PROPRESS"},"2092":{"code":2092,"dim":"Trois-Quart","name":"Tuyau 10' COP","cost":65,"sell":92.86,"category":"ROUGH PROPRESS"},"2093":{"code":2093,"dim":"Demi","name":"Coupling UPONOR","cost":2,"sell":2.86,"category":"ROUGH PEX"},"2094":{"code":2094,"dim":"Demi","name":"Antibélier UPONOR","cost":18,"sell":25.71,"category":"ROUGH UPONOR"},"2095":{"code":2095,"dim":"Demi","name":"Robinet de purge","cost":10,"sell":14.29,"category":"ROUGH PEX"},"2096":{"code":2096,"dim":"Demi","name":"Antibélier uponor A","cost":28,"sell":40,"category":"ROUGH UPONOR"},"3001":{"code":3001,"dim":"BNQ 4''","name":"TY","cost":5.5,"sell":6.88,"category":"FOND DE TERRE"},"3002":{"code":3002,"dim":"BNQ 4''","name":"4X3","cost":5.75,"sell":7.19,"category":"FOND DE TERRE"},"3003":{"code":3003,"dim":"BNQ 4''","name":"4X2 bushin","cost":4.25,"sell":5.31,"category":"FOND DE TERRE"},"3004":{"code":3004,"dim":"BNQ 4''","name":"45 Fit","cost":2.25,"sell":2.81,"category":"FOND DE TERRE"},"3005":{"code":3005,"dim":"BNQ 4''","name":"4X3 Bushin","cost":3.5,"sell":4.38,"category":"FOND DE TERRE"},"3006":{"code":3006,"dim":"BNQ 4''","name":"Tuyau 10'","cost":32,"sell":40,"category":"FOND DE TERRE"},"3007":{"code":3007,"dim":"18x24","name":"Bassin Sump Pump","cost":150,"sell":187.5,"category":"FOND DE TERRE"},"3008":{"code":3008,"dim":"18x24","name":"Couvercle Bassin Garage","cost":75,"sell":93.75,"category":"FOND DE TERRE"},"3009":{"code":3009,"dim":"18x24","name":"Couvercle Scellé","cost":80,"sell":100,"category":"FOND DE TERRE"},"3010":{"code":3010,"dim":"12x12","name":"Frost Pit avec Couvercle","cost":100,"sell":125,"category":"FOND DE TERRE"},"3011":{"code":3011,"dim":"Colle","name":"Gallon Colle BNQ","cost":60,"sell":75,"category":"FOND DE TERRE"},"3012":{"code":3012,"dim":"Colle","name":"Gallon Colle Abs","cost":60,"sell":75,"category":"FOND DE TERRE"},"3013":{"code":3013,"dim":"Trois-Quart","name":"Cop Molle 1 pieds","cost":12,"sell":15,"category":"FOND DE TERRE"},"3014":{"code":3014,"dim":"Trois-Quart","name":"Union Corporation","cost":35,"sell":43.75,"category":"FOND DE TERRE"},"3015":{"code":3015,"dim":"1.5","name":"Pompe 1/2 HP","cost":300,"sell":375,"category":"FOND DE TERRE"},"3016":{"code":3016,"dim":"1.5","name":"Pompe 1/2 HP ZOELLER","cost":400,"sell":500,"category":"FOND DE TERRE"},"3017":{"code":3017,"dim":"1.5","name":"Clapet Pompe","cost":25,"sell":31.25,"category":"FOND DE TERRE"},"3018":{"code":3018,"dim":"n/a","name":"Tube Ciment Plastique (pitch)","cost":7.5,"sell":9.38,"category":"FOND DE TERRE"},"3019":{"code":3019,"dim":"1.25","name":"Tuyau Evacuation Pompe Flex","cost":25,"sell":31.25,"category":"FOND DE TERRE"},"3020":{"code":3020,"dim":"1.5","name":"Pompe Liberty SJ10","cost":375,"sell":468.75,"category":"FOND DE TERRE"},"3021":{"code":3021,"dim":"BNQ 4''","name":"Coupling","cost":7,"sell":8.75,"category":"FOND DE TERRE"},"3022":{"code":3022,"dim":"BNQ 4''","name":"Coude 90","cost":15,"sell":18.75,"category":"FOND DE TERRE"},"3023":{"code":3023,"dim":"BNQ 4''","name":"Coude 45","cost":8,"sell":10,"category":"FOND DE TERRE"},"3024":{"code":3024,"dim":"BNQ 4''","name":"Coude 22.5","cost":8.69,"sell":10.86,"category":"FOND DE TERRE"},"3025":{"code":3025,"dim":"BNQ 4''","name":"Y","cost":12.5,"sell":15.62,"category":"FOND DE TERRE"},"3026":{"code":3026,"dim":"BNQ 4''","name":"TY","cost":15,"sell":18.75,"category":"FOND DE TERRE"},"3027":{"code":3027,"dim":"BNQ 4''","name":"P-Trap Collée","cost":30,"sell":37.5,"category":"FOND DE TERRE"},"3028":{"code":3028,"dim":"BNQ 4''","name":"Regard de nettoyage","cost":8,"sell":10,"category":"FOND DE TERRE"},"3029":{"code":3029,"dim":"BNQ 4''","name":"4X2 bushin","cost":10,"sell":12.5,"category":"FOND DE TERRE"},"3030":{"code":3030,"dim":"BNQ 4''","name":"45 Fit","cost":7.5,"sell":9.38,"category":"FOND DE TERRE"},"3031":{"code":3031,"dim":"BNQ 4''","name":"4X3 Bushin","cost":11,"sell":13.75,"category":"FOND DE TERRE"},"3032":{"code":3032,"dim":"BNQ 4''","name":"Tuyau 10'","cost":32,"sell":40,"category":"FOND DE TERRE"},"3033":{"code":3033,"dim":"3","name":"Capuchon FONTE","cost":11.75,"sell":14.69,"category":"FONTE"},"3034":{"code":3034,"dim":"3","name":"Y FONTE","cost":19,"sell":23.75,"category":"FONTE"},"3035":{"code":3035,"dim":"3","name":"TY FONTE","cost":19,"sell":23.75,"category":"FONTE"},"3036":{"code":3036,"dim":"3","name":"Coude 45 FONTE","cost":11,"sell":13.75,"category":"FONTE"},"3037":{"code":3037,"dim":"3","name":"Coude 90 FONTE","cost":13,"sell":16.25,"category":"FONTE"},"3038":{"code":3038,"dim":"3","name":"Y 3x2 FONTE","cost":18,"sell":22.5,"category":"FONTE"},"3039":{"code":3039,"dim":"3","name":"FERRULE FONTE","cost":18,"sell":22.5,"category":"FONTE"},"3040":{"code":3040,"dim":"2","name":"FERRULE FONTE","cost":6,"sell":7.5,"category":"FONTE"},"3041":{"code":3041,"dim":"2","name":"COLLET MJ","cost":4.5,"sell":5.62,"category":"FONTE"},"3042":{"code":3042,"dim":"3","name":"COLLET MJ","cost":10,"sell":12.5,"category":"FONTE"},"3043":{"code":3043,"dim":"3","name":"Longueur 10'","cost":80,"sell":100,"category":"FONTE"},"3044":{"code":3044,"dim":"1","name":"union Corporation","cost":45.39,"sell":56.74,"category":"FOND DE TERRE"},"3045":{"code":3045,"dim":"1","name":"cuivre molle 1 pied","cost":11,"sell":13.75,"category":"FOND DE TERRE"},"3046":{"code":3046,"dim":"18x24","name":"Bassin Garage","cost":100,"sell":125,"category":"FOND DE TERRE"},"3047":{"code":3047,"dim":"","name":"P trap chromé","cost":25,"sell":31.25,"category":"FOND DE TERRE"},"3048":{"code":3048,"dim":"4","name":"FERRULE FONTE","cost":17.5,"sell":21.88,"category":"FONTE"},"3049":{"code":3049,"dim":"4","name":"COLLET MJ","cost":8.5,"sell":10.62,"category":"FONTE"},"3050":{"code":3050,"dim":"1.5","name":"Coupling PVC","cost":2.87,"sell":3.59,"category":"FOND DE TERRE"},"3051":{"code":3051,"dim":"1.5","name":"Coude 90 PVC","cost":4.33,"sell":5.41,"category":"FOND DE TERRE"},"3052":{"code":3052,"dim":"1.5","name":"Coude 45 PVC","cost":3.64,"sell":4.55,"category":"FOND DE TERRE"},"3053":{"code":3053,"dim":"1.5","name":"Coude 22.5 PVC","cost":5.78,"sell":7.22,"category":"FOND DE TERRE"},"3054":{"code":3054,"dim":"1.5","name":"Bushing Reduit 2x 1 1/2 PVC","cost":3.25,"sell":4.06,"category":"FOND DE TERRE"},"3055":{"code":3055,"dim":"1.5","name":"Coupling Reduit 2x1 1/2 PVC","cost":6.18,"sell":7.72,"category":"FOND DE TERRE"},"3056":{"code":3056,"dim":"1.5","name":"P-Trap Collée PVC","cost":15.09,"sell":18.86,"category":"FOND DE TERRE"},"3057":{"code":3057,"dim":"1.5","name":"Cap Solide PVC","cost":5.5,"sell":6.88,"category":"FOND DE TERRE"},"3058":{"code":3058,"dim":"1.5","name":"Adapteur femelle PVC","cost":4.45,"sell":5.56,"category":"FOND DE TERRE"},"3059":{"code":3059,"dim":"1.5","name":"Adapteur male PVC","cost":3.67,"sell":4.59,"category":"FOND DE TERRE"},"3060":{"code":3060,"dim":"1.5","name":"Clapet PVC","cost":40.5,"sell":50.62,"category":"FOND DE TERRE"},"3061":{"code":3061,"dim":"1.5","name":"TY PVC","cost":6.26,"sell":7.82,"category":"FOND DE TERRE"},"3062":{"code":3062,"dim":"1.5","name":"Y PVC","cost":7.43,"sell":9.29,"category":"FOND DE TERRE"},"3063":{"code":3063,"dim":"1.5","name":"Longueur 12' PVC","cost":42.28,"sell":52.85,"category":"FOND DE TERRE"},"3064":{"code":3064,"dim":"2","name":"Coupling PVC","cost":4.17,"sell":5.21,"category":"FOND DE TERRE"},"3065":{"code":3065,"dim":"2","name":"Coude 90 PVC","cost":6.4,"sell":8,"category":"FOND DE TERRE"},"3066":{"code":3066,"dim":"2","name":"Coude 45 PVC","cost":5.41,"sell":6.76,"category":"FOND DE TERRE"},"3067":{"code":3067,"dim":"2","name":"Coude 22.5 PVC","cost":10.22,"sell":12.78,"category":"FOND DE TERRE"},"3068":{"code":3068,"dim":"2","name":"P-Trap Collée PVC","cost":25,"sell":31.25,"category":"FOND DE TERRE"},"3069":{"code":3069,"dim":"2","name":"Cap Solide PVC","cost":10,"sell":12.5,"category":"FOND DE TERRE"},"3070":{"code":3070,"dim":"2","name":"Clean-out PVC","cost":13.19,"sell":16.49,"category":"FOND DE TERRE"},"3071":{"code":3071,"dim":"2","name":"Y 2\" PVC","cost":13.48,"sell":16.85,"category":"FOND DE TERRE"},"3072":{"code":3072,"dim":"2","name":"Y 2x2x1 1/2 PVC","cost":12.63,"sell":15.79,"category":"FOND DE TERRE"},"3073":{"code":3073,"dim":"2","name":"Y 2x1 1/2x 1 1/2 PVC","cost":14.19,"sell":17.74,"category":"FOND DE TERRE"},"3074":{"code":3074,"dim":"2","name":"TY 2\" PVC","cost":12.16,"sell":15.2,"category":"FOND DE TERRE"},"3075":{"code":3075,"dim":"2","name":"TY 2x2x1 1/2 PVC","cost":9.61,"sell":12.01,"category":"FOND DE TERRE"},"3076":{"code":3076,"dim":"2","name":"TY 2x 1 1/2 x 1 1/2 PVC","cost":9.99,"sell":12.49,"category":"FOND DE TERRE"},"3077":{"code":3077,"dim":"2","name":"Clapet PVC","cost":50,"sell":62.5,"category":"FOND DE TERRE"},"3078":{"code":3078,"dim":"2","name":"Longueur 12' PVC","cost":57.18,"sell":71.47,"category":"FOND DE TERRE"},"3079":{"code":3079,"dim":"3","name":"Coupling PVC","cost":8.63,"sell":10.79,"category":"FOND DE TERRE"},"3080":{"code":3080,"dim":"3","name":"Coude 90 PVC","cost":17.14,"sell":21.43,"category":"FOND DE TERRE"},"3081":{"code":3081,"dim":"3","name":"Coude 45 PVC","cost":14.46,"sell":18.07,"category":"FOND DE TERRE"},"3082":{"code":3082,"dim":"3","name":"Coude 22.5 PVC","cost":21.57,"sell":26.96,"category":"FOND DE TERRE"},"3083":{"code":3083,"dim":"3","name":"P-Trap Collée PVC","cost":35,"sell":43.75,"category":"FOND DE TERRE"},"3084":{"code":3084,"dim":"3","name":"Cap Solide PVC","cost":20,"sell":25,"category":"FOND DE TERRE"},"3085":{"code":3085,"dim":"3","name":"Clean-out PVC","cost":35,"sell":43.75,"category":"FOND DE TERRE"},"3086":{"code":3086,"dim":"3","name":"Y 3 PVC","cost":27.28,"sell":34.1,"category":"FOND DE TERRE"},"3087":{"code":3087,"dim":"3","name":"Y 3x2 PVC","cost":22.28,"sell":27.85,"category":"FOND DE TERRE"},"3088":{"code":3088,"dim":"3","name":"Y 3x1 1/2 PVC","cost":20.16,"sell":25.2,"category":"FOND DE TERRE"},"3089":{"code":3089,"dim":"3","name":"Clapet PVC","cost":70,"sell":87.5,"category":"FOND DE TERRE"},"3090":{"code":3090,"dim":"3","name":"Longueur 12' PVC","cost":114.81,"sell":143.51,"category":"FOND DE TERRE"},"3091":{"code":3091,"dim":"4","name":"Y 4x4x3 FONTE","cost":35,"sell":43.75,"category":"FONTE"},"4007":{"code":4007,"dim":"1 1\\2","name":"Trap adapt","cost":3.5,"sell":4.12,"category":"FINITION"},"4008":{"code":4008,"dim":"1 1\\4","name":"Trap adapt","cost":3.75,"sell":4.41,"category":"FINITION"},"4009":{"code":4009,"dim":"1 1\\2","name":"Y Lave vaiselle","cost":6.38,"sell":7.51,"category":"FINITION"},"4010":{"code":4010,"dim":"1 1\\2","name":"P Trap Ajustable","cost":4.5,"sell":5.29,"category":"FINITION"},"4034":{"code":4034,"dim":"Demi","name":"Valve Angle 1/2 x 3/8","cost":12,"sell":14.12,"category":"FINITION"},"4035":{"code":4035,"dim":"Demi","name":"Valve Droite 1/1 x 3/8","cost":12,"sell":14.12,"category":"FINITION"},"4036":{"code":4036,"dim":"Speed Way","name":"toilette 12","cost":11,"sell":12.94,"category":"FINITION"},"4037":{"code":4037,"dim":"Speed Way","name":"Toilette 20","cost":11.5,"sell":13.53,"category":"FINITION"},"4038":{"code":4038,"dim":"Speed Way","name":"Lavabo 12","cost":6,"sell":7.06,"category":"FINITION"},"4039":{"code":4039,"dim":"Speed Way","name":"Lavabo 20","cost":8,"sell":9.41,"category":"FINITION"},"4040":{"code":4040,"dim":"Speed Way","name":"Frigo 5'","cost":18,"sell":21.18,"category":"FINITION"},"4041":{"code":4041,"dim":"Speed Way","name":"Frigo 10'","cost":28,"sell":32.94,"category":"FINITION"},"4042":{"code":4042,"dim":"Speed Way","name":"Lave Vaiselle","cost":20,"sell":23.53,"category":"FINITION"},"4043":{"code":4043,"dim":"Demi","name":"Valve Antibélier 1/2 x 3/8","cost":17,"sell":20,"category":"FINITION"},"4044":{"code":4044,"dim":"Demi","name":"Valve Antibélier 1/2 x 3/8 UPONOR","cost":31,"sell":36.47,"category":"FINITION"},"4045":{"code":4045,"dim":"Demi","name":"Flange Chromée","cost":4,"sell":4.71,"category":"FINITION"},"4046":{"code":4046,"dim":"n/a","name":"Tube Silicone Clair","cost":10,"sell":11.76,"category":"FINITION"},"4047":{"code":4047,"dim":"n/a","name":"Silicone DAP","cost":7.5,"sell":8.82,"category":"FINITION"},"4048":{"code":4048,"dim":"n/a","name":"Roulette Teflon","cost":1,"sell":1.18,"category":"FINITION"},"4049":{"code":4049,"dim":"4\"","name":"Flange Brass Pour Plomb Toil.","cost":16.5,"sell":19.41,"category":"FINITION"},"4050":{"code":4050,"dim":"4\"","name":"Flange Sioux Chief Twist N' Set","cost":38,"sell":44.71,"category":"FINITION"},"4051":{"code":4051,"dim":"n/a","name":"Bolt Toilette Brass","cost":7.89,"sell":9.28,"category":"FINITION"},"4052":{"code":4052,"dim":"n/a","name":"Bolt Toilette Plastique","cost":3,"sell":3.53,"category":"FINITION"},"4053":{"code":4053,"dim":"n/a","name":"Beigne Cire Toilette Regulier","cost":3.5,"sell":4.12,"category":"FINITION"},"4054":{"code":4054,"dim":"n/a","name":"Beigne Cire Toilette Jumbo","cost":4.5,"sell":5.29,"category":"FINITION"},"4055":{"code":4055,"dim":"Demi","name":"Valve Frigo 1/2x1/4","cost":30,"sell":35.29,"category":"FINITION"},"4056":{"code":4056,"dim":"24","name":"Panne Chauffe-Eau 24\"'","cost":25,"sell":29.41,"category":"FINITION"},"4057":{"code":4057,"dim":"26","name":"Panne Chauffe-Eau 26\"","cost":30,"sell":35.29,"category":"FINITION"},"4058":{"code":4058,"dim":"3\"","name":"Grille Chromée Drain Plancher","cost":10,"sell":11.76,"category":"FINITION"},"4059":{"code":4059,"dim":"1\"","name":"Mammelon Filleté","cost":3,"sell":3.53,"category":"FINITION"},"4060":{"code":4060,"dim":"1 1\\2","name":"Mammelon Filleté","cost":3.5,"sell":4.12,"category":"FINITION"},"4061":{"code":4061,"dim":"2\"","name":"Mammelon Filleté","cost":3.75,"sell":4.41,"category":"FINITION"},"4062":{"code":4062,"dim":"2.5","name":"Mammelon Filleté","cost":4,"sell":4.71,"category":"FINITION"},"4063":{"code":4063,"dim":"3","name":"Mammelon Filleté","cost":4.25,"sell":5,"category":"FINITION"},"4064":{"code":4064,"dim":"1.25","name":"Drain Lavabo Pop-Up","cost":30,"sell":35.29,"category":"FINITION"},"4065":{"code":4065,"dim":"1.5","name":"Crepine Evier Kindred","cost":30,"sell":35.29,"category":"FINITION"},"4066":{"code":4066,"dim":"1.5","name":"Tail-Piece 1 1/2 x 6 Brass","cost":7,"sell":8.24,"category":"FINITION"},"4067":{"code":4067,"dim":"Demi","name":"Robinet de purge","cost":13,"sell":15.29,"category":"FINITION"},"4068":{"code":4068,"dim":"Demi","name":"Sortie Bec de Bain","cost":7.5,"sell":8.82,"category":"FINITION"},"4069":{"code":4069,"dim":"Demi","name":"Valve Angle 1/2 x 3/8 PROPRESS","cost":22.5,"sell":26.47,"category":"FINITION"},"4070":{"code":4070,"dim":"Demi","name":"Valve Droite 1/2 x 3/8 PROPRESS","cost":22.5,"sell":26.47,"category":"FINITION"},"4071":{"code":4071,"dim":"n/a","name":"Valve remplissage toilette Korky","cost":30,"sell":35.29,"category":"FINITION"},"4072":{"code":4072,"dim":"1 1\\2","name":"P-Trap Ajustable PVC","cost":20,"sell":23.53,"category":"FINITION"},"4073":{"code":4073,"dim":"1 1\\2","name":"Coupling PVC","cost":4.25,"sell":5,"category":"FINITION"},"4074":{"code":4074,"dim":"1 1\\2","name":"Adapteur Siphon 1 1/2 x 1 1/4 PVC","cost":10.5,"sell":12.35,"category":"FINITION"},"4075":{"code":4075,"dim":"1.5","name":"P-Trap Collée  XFR","cost":42.5,"sell":50,"category":"FINITION"},"4076":{"code":4076,"dim":"1 1\\2","name":"Coupling XFR","cost":7,"sell":8.24,"category":"FINITION"},"4077":{"code":4077,"dim":"1 1\\2","name":"Coude 45 XFR","cost":8,"sell":9.41,"category":"FINITION"},"4078":{"code":4078,"dim":"1.5","name":"Longueur Tuyau XFR","cost":200,"sell":235.29,"category":"FINITION"},"4079":{"code":4079,"dim":"4","name":"Regard de nettoyage commercial","cost":35,"sell":41.18,"category":"FINITION"},"4080":{"code":4080,"dim":"4","name":"Clapet Antiretour","cost":40,"sell":47.06,"category":"FINITION"},"4081":{"code":4081,"dim":"n/a","name":"Support UNISTRUT 10'","cost":40,"sell":47.06,"category":"FINITION"},"4082":{"code":4082,"dim":"Trois-Quart","name":"Ball Valve AQUARISE","cost":150,"sell":176.47,"category":"FINITION"},"4083":{"code":4083,"dim":"POUCE","name":"Ball Valve AQUARISE","cost":163,"sell":191.76,"category":"FINITION"},"4084":{"code":4084,"dim":"1.5","name":"Ball Valve AQUARISE","cost":200,"sell":235.29,"category":"FINITION"},"4085":{"code":4085,"dim":"Trois-Quart","name":"Coude 90 AQUARISE","cost":10,"sell":11.76,"category":"FINITION"},"4086":{"code":4086,"dim":"POUCE","name":"T AQUARISE","cost":1,"sell":1.18,"category":"FINITION"},"4087":{"code":4087,"dim":"POUCE","name":"Bushing Reduit 1\"x3/4\"","cost":12,"sell":14.12,"category":"FINITION"},"4088":{"code":4088,"dim":"Demi","name":"Coude Oreille Cuivre","cost":7.75,"sell":9.12,"category":"FINITION"},"4089":{"code":4089,"dim":"60 Gal","name":"Chauffe-Eau Rheem Professionnal","cost":800,"sell":941.18,"category":"FINITION"},"4090":{"code":4090,"dim":"40 Gal","name":"Chauffe-Eau Rheem Professionnal","cost":650,"sell":764.71,"category":"FINITION"},"4091":{"code":4091,"dim":"Demi","name":"Hose Flexible Renforcee 1 pi","cost":1.5,"sell":1.76,"category":"FINITION"},"4092":{"code":4092,"dim":"n/a","name":"Extension Flange","cost":22,"sell":25.88,"category":"FINITION"},"4093":{"code":4093,"dim":"na","name":"rallonge barre thermo","cost":40,"sell":47.06,"category":"FINITION"},"4094":{"code":4094,"dim":"Demi","name":"Union Brass","cost":8.67,"sell":10.2,"category":"FINITION"},"4095":{"code":4095,"dim":"Demi","name":"Valve expension Finition","cost":20,"sell":23.53,"category":"FINITION"},"5001":{"code":5001,"dim":"1.5","name":"Adapteur Soude Cuivre C-M","cost":20.83,"sell":27.08,"category":"NOUVEAUX ITEMS"},"5002":{"code":5002,"dim":"1.5","name":"Coude 90 Cuivre","cost":13.23,"sell":17.20,"category":"NOUVEAUX ITEMS"},"5003":{"code":5003,"dim":"1.5","name":"Tuyau Cuivre L 12 pieds","cost":26.51,"sell":34.46,"category":"NOUVEAUX ITEMS"},"5004":{"code":5004,"dim":"1.5","name":"Tee Cuivre 1.5x1.5x0.5","cost":26.24,"sell":34.11,"category":"NOUVEAUX ITEMS"},"5005":{"code":5005,"dim":"1.5","name":"Tee Cuivre 1.5x1.5x0.75","cost":24.98,"sell":32.47,"category":"NOUVEAUX ITEMS"},"5006":{"code":5006,"dim":"1.5x0.75","name":"Manchon Reducteur Cuivre","cost":15.08,"sell":19.60,"category":"NOUVEAUX ITEMS"},"5007":{"code":5007,"dim":"0.5","name":"Adapteur Soude Cuivre C-M","cost":2.74,"sell":3.56,"category":"NOUVEAUX ITEMS"},"5008":{"code":5008,"dim":"300ml","name":"Silicone Transparent 300ml","cost":8.36,"sell":9.86,"category":"NOUVEAUX ITEMS"},"5009":{"code":5009,"dim":"2.5","name":"Manometre 0-100 psi","cost":10.61,"sell":12.52,"category":"NOUVEAUX ITEMS"},"5010":{"code":5010,"dim":"0.5x0.25","name":"Reduit Hex Laiton","cost":6.68,"sell":7.88,"category":"NOUVEAUX ITEMS"},"5011":{"code":5011,"dim":"4","name":"Adaptateur ABS RAC-JM","cost":11.66,"sell":14.58,"category":"NOUVEAUX ITEMS"},
  "5012":{"code":5012,"dim":"3/4","name":"Couplage Press C-C avec stop","cost":5.43,"sell":6.52,"category":"NOUVEAUX ITEMS"},
  "5013":{"code":5013,"dim":"1/2","name":"Drain Lavabo Push Chrome PDB150","cost":22.05,"sell":26.46,"category":"NOUVEAUX ITEMS"},
  "5014":{"code":5014,"dim":"1/2x12","name":"Flexible NF avec tete PEX","cost":28.19,"sell":33.83,"category":"NOUVEAUX ITEMS"},
  "5015":{"code":5015,"dim":"1/2","name":"Manchon PEX Laiton NL","cost":1.51,"sell":1.81,"category":"NOUVEAUX ITEMS"},
  "5016":{"code":5016,"dim":"1/2","name":"Coude 90 PEX Laiton NL","cost":2.29,"sell":2.75,"category":"NOUVEAUX ITEMS"},
  "5017":{"code":5017,"dim":"1/2","name":"Tee PEX Laiton NL","cost":2.86,"sell":3.43,"category":"NOUVEAUX ITEMS"},
  "5018":{"code":5018,"dim":"std","name":"Cire de Toilette Standard","cost":2.25,"sell":2.70,"category":"NOUVEAUX ITEMS"},
  "5019":{"code":5019,"dim":"3/8x7/8x12","name":"Flexible WC 12 pouces","cost":3.75,"sell":4.50,"category":"NOUVEAUX ITEMS"},
  "5020":{"code":5020,"dim":"3/8x7/8x20","name":"Flexible WC 20 pouces","cost":2.83,"sell":3.40,"category":"NOUVEAUX ITEMS"},
  "5021":{"code":5021,"dim":"1/2","name":"Bride Cuivre Chrome 1/2","cost":0.61,"sell":0.73,"category":"NOUVEAUX ITEMS"},
  "5022":{"code":5022,"dim":"4","name":"Bride Toilette Laiton 4 pouces","cost":10.78,"sell":12.94,"category":"NOUVEAUX ITEMS"},
  "5023":{"code":5023,"dim":"1.5x0.5","name":"ABS Y Lave-Vaisselle","cost":6.94,"sell":8.33,"category":"NOUVEAUX ITEMS"}};

const TPS = 0.05;
const TVQ = 0.09975;
const CAT_COLORS = {
  "ROUGH ABS": "#e85d26",
  "ROUGH PEX": "#2563eb",
  "FOND DE TERRE": "#16a34a",
  "FINITION": "#9333ea", "ROUGH UPONOR": "#0891b2", "ROUGH PROPRESS": "#c2410c", "FONTE": "#475569", "ROUGH CUIVRE": "#b45309",
  "NOUVEAUX ITEMS": "#7c3aed",
};

const DEFAULT_MARGINS = { 'ROUGH ABS': 0.30, 'ROUGH PEX': 0.30, 'ROUGH UPONOR': 0.30, 'ROUGH PROPRESS': 0.30, 'FOND DE TERRE': 0.20, 'FONTE': 0.20,'ROUGH CUIVRE': 0.25,
  'NOUVEAUX ITEMS': 0.20, 'FINITION': 0.15 };
const fmt = (n) => `$${n.toFixed(2)}`;
const sheetClick = (code) => (e) => { e.stopPropagation(); openProductSheet(code); }; // touche un nom d'item → sa fiche

// ── CALENDRIER ─────────────────────────────────────────────────────────────
const CAL_DAYS   = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
const CAL_MONTHS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const EV_COLORS  = { scheduled:'#1a6bb5', completed:'#16a34a', cancelled:'#c0392b', pending:'#d97706' };
const EV_LABELS  = { scheduled:'Planifié', completed:'Complété', cancelled:'Annulé', pending:'En attente' };
const EMPTY_EV_FORM = { title:'', clientName:'', clientPhone:'', clientEmail:'', address:'', date:'', endDate:'', allDay:false, autoReminder:false, myRem:['eve'], memoDate:'', memoTime:'', memoText:'', time:'09:00', duration:'2', notes:'', status:'scheduled', type:'', needsSignature:false };
const EMPTY_SIG_STATE = { eventId: null, sigData: null };
const dateStr = (y,m,d) => `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
const daysInMonth = (y,m) => new Date(y,m+1,0).getDate();
const firstWeekday = (y,m) => { const d=new Date(y,m,1).getDay(); return d===0?6:d-1; }; // Lun=0
const pct = (n) => `${Math.round(n * 100)}%`;

async function parseNotesWithAI(text, customProds = {}) {
  const allCatalog = { ...PRODUCTS, ...customProds };
  const productList = Object.values(allCatalog).map(p => `${p.code}: ${p.name} (${p.dim}) [${p.category}]`).join('\n');
  const prompt = `You are a plumbing materials invoice assistant. Parse the following Apple Notes text from a plumber's job site takeoff and extract all materials with quantities.

PRODUCT CATALOG (code: name (dimension) [category]):
${productList}

NOTES TEXT:
${text}

Return ONLY a JSON array with no explanation, no markdown fences. Each item must have:
- "note": the original text fragment from the notes (exact words used)
- "qty": quantity as a decimal number (float) - preserve fractions exactly. "2.5 longueurs" → 2.5
- "confidence": number from 0 to 1 indicating how confident you are in the match
- "matches": array of up to 3 best matching products from catalog, each with:
  - "code": product code (integer)
  - "name": product name from catalog
  - "dim": dimension
  - "category": category
  - "reason": brief reason why this matches (1 sentence max)

Rules:
- confidence >= 0.85 means you are very sure (exact or near-exact name match)
- confidence < 0.85 means there is ambiguity - provide 2-3 alternatives in matches array
- If a product code is written directly (like "1003"), confidence = 1.0
- Preserve decimal quantities exactly
- NEVER match "valve" to a T or TY pipe fitting
- NEVER match "coude" to a valve
- "valve antibelier uponor" → code 4044, confidence 1.0
- "valve antibelier" → code 4043, confidence 1.0
- "valve angle" → code 4034 or 4069 only
- "valve droite" → code 4035 or 4070 only
- The first item in "matches" is always your best guess`;

  const response = await fetch("/api/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-5-5",
      max_tokens: 24000,
      messages: [{ role: "user", content: prompt }]
    })
  });
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));
  if (!data.content || !Array.isArray(data.content)) throw new Error("Réponse invalide: " + JSON.stringify(data));
  const raw = data.content.map(i => i.text || "").join("");
  const clean = raw.replace(/```json|```/g, "").trim();
  return JSON.parse(clean);
}

const SAMPLE_NOTES = `Maison Martin - Salle de bain principale
Date: 8 mars 2026

Rough ABS:
- 6x coude 90 1.5"
- 4x coude 45 1.5"  
- 2x TY 1.5"
- 1x P-trap collée 1.5"
- 3x coupling 2"
- 1x tuyau 12' 2"

Finition:
- 2x valve antibélier UPONOR
- 1x beigne cire toilette jumbo
- 2x bolt toilette plastique
- 1x flange chromée
- 1x p-trap ajustable

Alimentation eau:
- 4x coude 90 UPONOR 1/2
- 2x T UPONOR 1/2
- 3x bague UPONOR demi`;

const THEMES = {
  dark: {
    name: "🌑 Sombre",
    bg: "#0f0f0f", header: "#1a1a1a", card: "#1a1a1a", border: "#2a2a2a",
    accent: "#e85d26", text: "#e8e8e8", textMuted: "#888", textLight: "#555",
    inputBg: "#0f0f0f", rowAlt: "#141414", rowBorder: "#1f1f1f",
  },
  light: {
    name: "☀️ Clair",
    bg: "#f5f5f5", header: "#ffffff", card: "#ffffff", border: "#e0e0e0",
    accent: "#e85d26", text: "#1a1a1a", textMuted: "#555", textLight: "#999",
    inputBg: "#fafafa", rowAlt: "#fafafa", rowBorder: "#eeeeee",
  },
  blue: {
    name: "🔵 Bleu",
    bg: "#ddeeff", header: "#1a3a5c", card: "#ffffff", border: "#b0cfe8",
    accent: "#1a6bb5", text: "#1a2a3a", textMuted: "#4a6a8a", textLight: "#7a9ab5",
    inputBg: "#f0f7ff", rowAlt: "#f5faff", rowBorder: "#e0eef8",
  },
  green: {
    name: "🟢 Vert",
    bg: "#e8f5e9", header: "#1b5e20", card: "#ffffff", border: "#a5d6a7",
    accent: "#2e7d32", text: "#1b2e1c", textMuted: "#4a7a4e", textLight: "#7aaa7e",
    inputBg: "#f1f8f1", rowAlt: "#f5fbf5", rowBorder: "#dceedd",
  },
  navy: {
    name: "🌊 Marine",
    bg: "#1a2340", header: "#0f1628", card: "#1e2a4a", border: "#2d3d6a",
    accent: "#4a90d9", text: "#e8eeff", textMuted: "#8899cc", textLight: "#556699",
    inputBg: "#151e38", rowAlt: "#1c2642", rowBorder: "#253357",
  },
  girlypop: {
    name: "🌸 Girlypop",
    bg: "#fff0f6", header: "#d63384", card: "#ffffff", border: "#f9a8d4",
    accent: "#e91e8c", text: "#4a0028", textMuted: "#a0426e", textLight: "#c77fa0",
    inputBg: "#fff5f9", rowAlt: "#fff0f6", rowBorder: "#fce4ec",
  },
  neon: {
    name: "🌌 Néon",
    bg: "#050a17", header: "#0a1226", headerBg: "rgba(6,12,30,0.78)", card: "#0c1630", border: "#1b2b55",
    accent: "#0891b2", text: "#e6f1ff", textMuted: "#8aa4c8", textLight: "#4f668c",
    inputBg: "#08112a", rowAlt: "#0a142e", rowBorder: "#15244a",
  },
  clair: {
    name: "✨ Clair épuré",
    bg: "#eef1fb", header: "#4338ca", headerBg: "linear-gradient(120deg, rgba(67,56,202,0.94), rgba(124,58,237,0.92) 60%, rgba(219,39,119,0.9))", card: "#ffffff", border: "#dde2f4",
    accent: "#5b4fe0", text: "#1b1d3a", textMuted: "#5a5f86", textLight: "#9aa0c3",
    inputBg: "#f6f7fe", rowAlt: "#f7f8fe", rowBorder: "#eceffa",
  },
};

function SigningPage({ token }) {
  const [status, setStatus] = React.useState('loading');
  const [info, setInfo] = React.useState({});
  const [errorMsg, setErrorMsg] = React.useState('');
  React.useEffect(() => {
    fetch('/api/sign-agreement?token=' + token + '&check=1')
      .then(r => r.json())
      .then(d => {
        if (d.error) { setStatus('error'); setErrorMsg(d.error); }
        else { setInfo(d); if (d.status === 'signed') setStatus('signed'); else setStatus('pending'); }
      }).catch(e => { setStatus('error'); setErrorMsg(e.message); });
  }, [token]);
  const handleSign = () => {
    setStatus('signing');
    fetch('/api/sign-agreement', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({token}) })
      .then(r => r.json())
      .then(d => { if (d.ok) setStatus('signed'); else { setStatus('pending'); setErrorMsg(d.error || 'Erreur'); } })
      .catch(e => { setStatus('pending'); setErrorMsg(e.message); });
  };
  const box = { maxWidth:480,margin:'60px auto',padding:32,borderRadius:12,boxShadow:'0 2px 16px rgba(0,0,0,0.12)',fontFamily:'sans-serif',background:'#fff' };
  const ce = React.createElement;
  if (status === 'loading') return ce('div', {style:box}, ce('p', null, 'Chargement...'));
  if (status === 'error') return ce('div', {style:box}, ce('h2', {style:{color:'#c62828'}}, 'Erreur'), ce('p', null, errorMsg));
  if (status === 'signed') return ce('div', {style:box}, ce('h2', {style:{color:'#2e7d32'}}, '\u2705 Entente sign\u00e9e'), ce('p', null, 'Merci! Votre accord a \u00e9t\u00e9 enregistr\u00e9.'));
  return ce('div', {style:box},
    ce('h2', {style:{marginBottom:8}}, 'Entente de service'),
    ce('p', null, 'Client: ' + (info.clientName || '')),
    ce('p', null, 'Adresse: ' + (info.address || '')),
    ce('p', null, 'Date: ' + (info.date || '')),
    ce('p', {style:{marginBottom:16}}, 'Travaux: ' + (info.jobDesc || '')),
    ce('p', {style:{fontSize:13,color:'#555',marginBottom:16}}, 'En cliquant sur Accepter, vous confirmez avoir lu et accept\u00e9 les conditions.'),
    ce('button', {onClick: status==='signing'?null:handleSign, disabled: status==='signing', style:{padding:'12px 28px',background:'#1565c0',color:'white',border:'none',borderRadius:8,fontSize:16,cursor:'pointer',fontWeight:700}}, status==='signing' ? 'Signature...' : 'Accepter l\u0027entente de service')
  );
}
export default function App() {
  const [tab, setTab] = useState(() => { const t = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("tab") : ""; return t === "finances" ? "finances" : t === "catalog" ? "catalog" : t === "schedule" ? "schedule" : "parse"; });
  const [categoryOverrides, setCategoryOverrides] = useState(() => { try { return JSON.parse(localStorage.getItem('catOverrides') || '{}'); } catch(e) { return {}; } });
  const [customCategories, setCustomCategories] = useState(() => { try { return JSON.parse(localStorage.getItem('customCats') || '[]'); } catch(e) { return []; } });
  const [editingCategoryFor, setEditingCategoryFor] = useState(null);
  const [showNewCatForm, setShowNewCatForm] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#7c3aed');
  const [rapportData, setRapportData] = useState(null);
  const [rapportLoading, setRapportLoading] = useState(false);
  const [selectedItems, setSelectedItems] = useState(new Set());
  const [bulkCat, setBulkCat] = useState('');
  const [notesText, setNotesText] = useState(() => localStorage.getItem('notesText') ?? SAMPLE_NOTES);
  useEffect(() => { localStorage.setItem('notesText', notesText); }, [notesText]);
  const [invoiceItems, setInvoiceItems] = useState(() => (draft0 ? draft0.items : []));
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState(null);
  const [clientName, setClientName] = useState(() => (draft0 && draft0.clientName) || "");
  const [jobDesc, setJobDesc] = useState(() => (draft0 && draft0.jobDesc) || "");
  const [invoiceNum, setInvoiceNum] = useState(() => (draft0 && draft0.invoiceNum) || "001");
  const [showShopping, setShowShopping] = useState(false);
  const [gapOnly, setGapOnly] = useState(false);
  const [leaveBanner, setLeaveBanner] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCat, setSelectedCat] = useState("ALL");
  const [themeName, setThemeName] = useState(() => localStorage.getItem('themeName') || "blue");
  useEffect(() => { localStorage.setItem('themeName', themeName); }, [themeName]);
  const [showThemes, setShowThemes] = useState(false);
  const [customProducts, setCustomProducts] = useState(() => {
    try { return JSON.parse(localStorage.getItem('customProducts') || '{}'); } catch(e) { return {}; }
  });
  const supplierIndex = useSupplierIndex(tab === "catalog", { ...PRODUCTS, ...customProducts });
  const [showAddForm, setShowAddForm] = useState(false);
  const [newProduct, setNewProduct] = useState({ code: '', name: '', dim: '', category: 'ROUGH ABS', cost: '' });
  const [addError, setAddError] = useState('');
  const [editingCode, setEditingCode] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [pendingReview, setPendingReview] = useState([]); // items needing user selection
  const [invoiceEventId, setInvoiceEventId] = useState(() => (draft0 && draft0.invoiceEventId) || ''); // rendez-vous auquel la liste de matériel est ajoutée
  const [priceFrozen, setPriceFrozen] = useState(() => !!(draft0 && draft0.priceFrozen)); // « Garder les anciens prix » d'une liste rouverte
  const versionBaseRef = useRef((draft0 && draft0.versionBase) || null); // liste rouverte: { id } de la version d'origine (jamais modifiée)
  const [priceNote, setPriceNote] = useState(null); // { n, old, now, items } prix mis à jour à la réouverture d'une liste
  const [invoiceEditId, setInvoiceEditId] = useState(() => (draft0 && draft0.invoiceEditId) || null); // liste rouverte depuis un rendez-vous: « Sauvegarder » la met à jour au lieu d'en créer une autre
  const [invoiceEntryId, setInvoiceEntryId] = useState(() => (draft0 && draft0.invoiceEntryId) || null); // dernière sauvegarde (historique) de la liste en cours
  const [catSection, setCatSection] = useState(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'econ' ? 'fournisseurs' : 'tout')); // onglet Catalogue: tout | interne | fournisseurs
  // Tant qu'il reste des items à confirmer après l'analyse, on reste sur l'écran des notes (même si on touche l'onglet Liste)
  const [reviewNag, setReviewNag] = useState(false);
  useEffect(() => {
    if (tab === 'invoice' && pendingReview.length > 0) { setTab('parse'); setReviewNag(true); }
    if (pendingReview.length === 0) setReviewNag(false);
  }, [tab, pendingReview.length]);
  const supplierRows = useAllSupplierItems(pendingReview.length > 0 || tab === 'catalog'); // catalogue fournisseurs (propositions pour les items à confirmer)
  const [categoryMargins, setCategoryMargins] = useState(() => {
    try { return JSON.parse(localStorage.getItem('categoryMargins') || 'null') || { ...DEFAULT_MARGINS }; } catch(e) { return { ...DEFAULT_MARGINS }; }
  });
  const [showMarginSettings, setShowMarginSettings] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null);
  const [listHistory, setListHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem('listHistory') || '[]'); } catch(e) { return []; }
  });
  const [historySync, setHistorySync] = useState(null); // null | 'sync' | 'ok' | 'offline'
  const [catalogSync, setCatalogSync] = useState(null);
  const [editingHistoryId, setEditingHistoryId] = useState(null);
  const [editHistoryForm, setEditHistoryForm] = useState({ clientName: '', jobDesc: '', invoiceNum: '' });
  const [jobAddress, setJobAddress] = useState(() => (draft0 && draft0.jobAddress) || '');
  const [margeBonus, setMargeBonus] = useState(() => (draft0 && draft0.margeBonus) || 0); // 0 | 0.05 | 0.10 | 0.15 | 0.20
  React.useEffect(() => { // sauvegarde automatique de la liste en cours
    try {
      if (invoiceItems.length) localStorage.setItem(DRAFT_KEY, JSON.stringify({ items: invoiceItems, clientName, jobAddress, jobDesc, invoiceNum, margeBonus, invoiceEventId, invoiceEntryId, invoiceEditId, priceFrozen, versionBase: versionBaseRef.current, at: Date.now() }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch (e) { /* stockage plein ou refusé: tant pis */ }
  }, [invoiceItems, clientName, jobAddress, jobDesc, invoiceNum, margeBonus, invoiceEventId, invoiceEntryId, invoiceEditId, priceFrozen]);
  const [invoiceSaved, setInvoiceSaved] = useState(false); // feedback bouton sauvegarder

  // ── HORAIRE STATE ──────────────────────────────────────────────────────────
  const [listSchedule, setListSchedule] = useState(() => { try { return JSON.parse(localStorage.getItem('listSchedule') || '[]'); } catch(e) { return []; } });
  const [scheduleSync, setScheduleSync] = useState(null);
  const [calYear,  setCalYear]  = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [selectedDay, setSelectedDay] = useState(null); // 'YYYY-MM-DD'
  const [calView, setCalView] = useState('grille'); // grille | liste | journal
  const [showEvForm, setShowEvForm] = useState(false);
  const [editingEvId, setEditingEvId] = useState(null);
  const [evForm, setEvForm] = useState(EMPTY_EV_FORM);
  const [sigState, setSigState] = useState(EMPTY_SIG_STATE); // pad de signature
  const [sigCanvasRef] = useState({ current: null });
  const [stockMoves, setStockMoves] = useState([]); // sorties de stock déjà faites (par liste de l'historique)
  const loadStockMoves = () => fetch('/api/catalog-data?stock=1&moves=1').then(r => r.json()).then(m => Array.isArray(m) && setStockMoves(m)).catch(() => {});
  useEffect(() => { if (tab === 'history') loadStockMoves(); }, [tab]); // eslint-disable-line
  const [reminderSending, setReminderSending] = useState({}); // { [eventId]: 'sending'|'ok'|'err' }
  const [agreementMap, setAgreementMap] = React.useState(() => { try { return JSON.parse(localStorage.getItem('agreementMap') || '{}'); } catch(_) { return {}; } });

  const subtotalBase = invoiceItems.reduce((s, i) => s + i.qty * i.product.sell, 0);
  const bonusAmount = subtotalBase * margeBonus;
  // Bonification (+) ou rabais (−) de marge sur la liste: prix × (1 + margeBonus)
  const bonusLabel = (b) => b > 0 ? `📈 Marge +${Math.round(b * 100)}%` : `📉 Rabais de volume ${Math.round(b * 100)}%`.replace('-', '−');
  const bonusBtn = (pct, compact, zeroLabel = 'Aucune') => {
    const on = Math.abs(margeBonus - pct / 100) < 1e-9;
    const col = pct > 0 ? '#16a34a' : '#dc2626';
    return (
      <button key={pct} onClick={() => setMargeBonus(pct / 100)}
        style={{ ...(compact ? { padding: '6px 10px' } : { flex: 1, minWidth: 52, padding: '10px 4px', touchAction: 'manipulation' }),
          background: on && pct !== 0 ? col : C.inputBg, border: `2px solid ${on && pct !== 0 ? col : C.border}`,
          borderRadius: compact ? 6 : 8, color: on && pct !== 0 ? 'white' : (pct < 0 ? col : C.textMuted),
          cursor: 'pointer', fontFamily: 'inherit', fontSize: compact ? 13 : 14, fontWeight: 700 }}>
        {pct === 0 ? (compact ? '—' : zeroLabel) : pct > 0 ? `+${pct}%` : `−${-pct}%`}
      </button>
    );
  };
  const subtotal = subtotalBase + bonusAmount;
  const tps = subtotal * TPS;
  const tvq = subtotal * TVQ;
  const total = subtotal + tps + tvq;
  // Profit de la liste (interne, jamais imprimé): vente avant taxes − coûtant (raccord + bagues UPONOR)
  const costTotal = invoiceItems.reduce((s, i) => s + i.qty * ((Number(i.product.cost) || 0) + (Number(i.product.ringCost) || 0)), 0);
  const profit = subtotal - costTotal;
  const profitRow = (big) => invoiceItems.length > 0 && (
    <div className="no-print" style={{ marginTop: big ? 12 : 14, padding: big ? '10px 12px' : '8px 10px', borderRadius: 8, background: profit >= 0 ? 'rgba(22,163,74,0.10)' : 'rgba(220,38,38,0.10)', border: `1px dashed ${profit >= 0 ? '#16a34a' : '#dc2626'}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: big ? 17 : 15, fontWeight: 700, color: profit >= 0 ? '#16a34a' : '#dc2626' }}>
        <span>💰 Profit</span><span>{fmt(profit)}{subtotal > 0 ? ` (${Math.round(profit / subtotal * 100)} %)` : ''}</span>
      </div>
      <div style={{ fontSize: 11, color: C.textMuted, marginTop: 3 }}>Avant taxes · coûtant {fmt(costTotal)} · visible seulement dans l'app (jamais imprimé)</div>
    </div>
  );

  const getSellPrice = (cost, category, overrideMargin, ringCost = 0) => { // ringCost = bagues UPONOR comprises (rings.js)
    const margin = overrideMargin != null ? overrideMargin : (categoryMargins[category] ?? DEFAULT_MARGINS[category] ?? 0.30);
    return parseFloat(((cost + (ringCost || 0)) / (1 - margin)).toFixed(2));
  };

  // Produits dont le prix de vente ne suit pas la marge de leur catégorie (sans marge individuelle)
  const customProductsRef = useRef(customProducts); customProductsRef.current = customProducts;
  // coût des bagues UPONOR comprises dans un raccord (0 si aucune)
  const ringOf = (p) => ringInfo(p, { ...PRODUCTS, ...customProductsRef.current }).cost;
  const staleProducts = (margins, onlyCats, ringsOnly) => {
    const out = [];
    const all = { ...PRODUCTS, ...customProductsRef.current };
    const pr = ringPrices(all);
    Object.values(all).forEach(p => {
      if (!p || !(p.cost > 0)) return;
      const rc = ringInfo(p, all, pr).cost;
      const ringChanged = Math.abs(rc - (Number(p.ringCost) || 0)) > 0.00005;
      if (ringsOnly ? !ringChanged : (p.overrideMargin != null && !ringChanged)) return;
      if (onlyCats && !onlyCats.includes(p.category)) return;
      const m = p.overrideMargin != null ? p.overrideMargin : (margins[p.category] ?? DEFAULT_MARGINS[p.category] ?? 0.30);
      const sell = parseFloat(((p.cost + rc) / (1 - m)).toFixed(2));
      if (ringChanged || Math.abs(sell - (Number(p.sell) || 0)) > 0.004) {
        const np = { ...p, sell };
        if (rc > 0) np.ringCost = rc; else delete np.ringCost;
        out.push(np);
      }
    });
    return out;
  };
  // ── Prix en temps réel de la liste OUVERTE ──
  // La liste ouverte suit toujours le prix actuel du catalogue (coût, prix de vente, bagues).
  // Les listes de l'historique ne changent jamais seules. Exception: une liste reliée à un rendez-vous
  // déjà facturé (« 🧾 Facture envoyée ») ou dont on a choisi « Garder les anciens prix » garde ses prix figés.
  const curProduct = (code) => { const k = String(code); return customProducts[k] || PRODUCTS[k] || null; };
  const livePrice = (i) => {
    const cur = i && i.product && curProduct(i.product.code);
    if (!cur) return i;
    const r2 = (v) => Math.round((Number(v) || 0) * 100);
    const rc = Number(cur.ringCost) > 0 ? Number(cur.ringCost) : 0, oldRc = Number(i.product.ringCost) > 0 ? Number(i.product.ringCost) : 0;
    if (r2(cur.sell) === r2(i.product.sell) && r2(cur.cost) === r2(i.product.cost) && r2(rc) === r2(oldRc)) return i;
    const q = { ...i.product, sell: cur.sell, cost: cur.cost };
    if (rc) q.ringCost = rc; else delete q.ringCost;
    return { ...i, product: q };
  };
  const listEvent = invoiceEventId ? listSchedule.find(e => e.id === invoiceEventId) : null;
  const listInvoiced = !!(listEvent && listEvent.invoiced);
  // Rendez-vous pas encore chargé (démarrage de l'app): on ne touche pas aux prix tant qu'on ne sait pas s'il est facturé
  const pricesLocked = priceFrozen || listInvoiced || (!!invoiceEventId && !listEvent);
  React.useEffect(() => {
    if (pricesLocked || !invoiceItems.length) return;
    const next = invoiceItems.map(livePrice);
    if (next.some((x, k) => x !== invoiceItems[k])) setInvoiceItems(next);
  }, [customProducts, invoiceItems, pricesLocked]); // eslint-disable-line react-hooks/exhaustive-deps
  // Réouverture d'une liste sauvegardée: on note les prix qui changent pour l'afficher clairement
  const listSub = (items, bonus) => (items || []).reduce((s2, i) => s2 + (Number(i.qty) || 0) * (Number(i.product && i.product.sell) || 0), 0) * (1 + (bonus || 0));
  const notePriceChanges = (entry) => {
    const items = entry.items || [];
    const ev = entry.eventId ? listSchedule.find(e => e.id === entry.eventId) : null;
    if (ev && ev.invoiced) { setPriceNote(null); return; }
    const next = items.map(livePrice);
    const n = next.filter((x, k) => x !== items[k]).length;
    setPriceNote(n ? { n, old: listSub(items, entry.margeBonus), now: listSub(next, entry.margeBonus), items, baseId: entry.id } : null);
  };
  const keepOldPrices = () => {
    if (!priceNote) return;
    // Une version a déjà été créée avec les nouveaux prix: on la retire, l'originale redevient la liste ouverte
    const cur = invoiceEntryId && listHistoryRef.current.find(e => e.id === invoiceEntryId);
    if (cur && cur.prevId && priceNote.baseId === cur.prevId) { deleteFromHistory(cur.id); setInvoiceEntryId(null); setInvoiceEditId(null); versionBaseRef.current = { id: cur.prevId }; }
    setPriceFrozen(true); setInvoiceItems(priceNote.items); setPriceNote(null);
  };
  const useCurrentPrices = () => { setPriceFrozen(false); setPriceNote(null); };
  const priceBanner = () => {
    const money2 = (v) => (Number(v) || 0).toLocaleString('fr-CA', { style: 'currency', currency: 'CAD' });
    const box = (bg, bd, col) => ({ background: bg, border: `1px solid ${bd}`, color: col, borderRadius: 10, padding: '10px 12px', fontSize: 13, marginBottom: 10, lineHeight: 1.4 });
    const btn = { marginTop: 6, padding: '6px 10px', borderRadius: 8, border: '1px solid currentColor', background: 'transparent', color: 'inherit', fontWeight: 700, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' };
    if (!invoiceItems.length) return null;
    if (listInvoiced) return <div style={box('#f1f5f9', '#94a3b8', '#334155')}>🔒 <strong>Facture déjà envoyée (Sage)</strong>{listEvent.invoicedAt ? ` le ${String(listEvent.invoicedAt).slice(0, 10)}` : ''}: les prix de cette liste sont <strong>figés</strong> (ceux de la facture). Les changements du catalogue ne la touchent pas.</div>;
    if (priceFrozen) return <div style={box('#f1f5f9', '#94a3b8', '#334155')}>🔒 <strong>Anciens prix gardés</strong> pour cette liste (le catalogue ne la change pas).<br /><button style={btn} onClick={useCurrentPrices}>🔄 Passer aux prix d'aujourd'hui</button></div>;
    if (priceNote) return <div style={box('#fff7ed', '#fdba74', '#9a3412')}>🔄 <strong>{priceNote.n} prix mis à jour aux prix d'aujourd'hui.</strong> Sous-total sauvegardé {money2(priceNote.old)} → maintenant {money2(priceNote.now)}.<br /><button style={btn} onClick={keepOldPrices}>Garder les anciens prix</button> <button style={btn} onClick={() => setPriceNote(null)}>OK</button></div>;
    return null;
  };
  const [marginMsg, setMarginMsg] = useState('');
  // Recalcule le prix de vente des produits touchés, dans le catalogue (cet appareil + serveur) et dans la liste ouverte
  const applyPrices = (list) => {
    if (!list.length) return 0;
    const updated = { ...customProductsRef.current };
    const byCode = {};
    list.forEach(p => { updated[String(p.code)] = p; byCode[String(p.code)] = p; });
    customProductsRef.current = updated;
    setCustomProducts(updated);
    localStorage.setItem('customProducts', JSON.stringify(updated));
    for (let i = 0; i < list.length; i += 200) {
      fetch('/api/catalog-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'saveMany', products: list.slice(i, i + 200) }) }).catch(() => {});
    }
    return list.length;
  };
  // Bagues UPONOR: quand le prix d'une bague (ou le catalogue) change, les raccords UPONOR suivent tout seuls
  useEffect(() => {
    const t = setTimeout(() => { const list = staleProducts(categoryMargins, null, true); if (list.length) applyPrices(list); }, 1500);
    return () => clearTimeout(t);
  }, [customProducts]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nombre de bagues choisi à la main dans la fiche (null = automatique)
  const setProductRings = (code, n) => {
    const key = String(code);
    const base = { ...(PRODUCTS[key] || {}), ...(customProductsRef.current[key] || {}) };
    if (!base.name) return false;
    const p = { ...base };
    if (n == null || n === '') delete p.rings; else p.rings = Math.max(0, Math.min(6, parseInt(n, 10) || 0));
    const rc = ringOf(p);
    p.sell = getSellPrice(p.cost, p.category, p.overrideMargin, rc);
    if (rc > 0) p.ringCost = rc; else delete p.ringCost;
    applyPrices([p]);
    return p;
  };
  // Marge individuelle d'un produit (fiche): m = 0..0.95, null = revenir à la marge de la catégorie
  const setProductMargin = (code, m) => {
    const key = String(code);
    const base = { ...(PRODUCTS[key] || {}), ...(customProductsRef.current[key] || {}) };
    if (!base.name) return false;
    const p = { ...base };
    if (m == null) delete p.overrideMargin; else p.overrideMargin = Math.max(0, Math.min(0.95, m));
    const rc = ringOf(p);
    p.sell = getSellPrice(p.cost, p.category, p.overrideMargin, rc);
    if (rc > 0) p.ringCost = rc; else delete p.ringCost;
    applyPrices([p]);
    return p;
  };
  const marginTimerRef = useRef(null);
  const marginCatsRef = useRef(new Set());
  const saveCategoryMargins = (updated) => {
    const changedCats = Object.keys(updated).filter(c => updated[c] !== categoryMargins[c]);
    changedCats.forEach(c => marginCatsRef.current.add(c));
    setCategoryMargins(updated);
    localStorage.setItem('categoryMargins', JSON.stringify(updated));
    // le curseur bouge en continu: on attend qu'il soit relâché avant de recalculer les prix
    if (marginTimerRef.current) clearTimeout(marginTimerRef.current);
    marginTimerRef.current = setTimeout(() => {
      marginTimerRef.current = null;
      const cats = [...marginCatsRef.current]; marginCatsRef.current = new Set();
      const n = applyPrices(staleProducts(updated, cats));
      fetch('/api/catalog-data?margins=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ margins: updated }) }).catch(() => {});
      setMarginMsg(n ? `✓ ${n} prix de vente mis à jour dans le catalogue (${cats.join(', ')})` : '✓ Marge enregistrée (aucun prix à changer)');
    }, 1200);
  };
  const applyAllMargins = () => {
    const list = staleProducts(categoryMargins);
    if (!list.length) { setMarginMsg('✓ Tous les prix suivent déjà les marges'); return; }
    if (!window.confirm(`Recalculer le prix de vente de ${list.length} produit(s) selon les marges affichées?\n(Les produits avec une marge individuelle ne changent pas. Les listes déjà sauvegardées ne changent pas.)`)) return;
    const n = applyPrices(list);
    fetch('/api/catalog-data?margins=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ margins: categoryMargins }) }).catch(() => {});
    setMarginMsg(`✓ ${n} prix de vente mis à jour dans le catalogue`);
  };
  const marginTools = () => {
    const stale = tab === 'margins' ? staleProducts(categoryMargins) : [];
    return (
      <div style={{ marginBottom: 14 }}>
        {marginMsg && <div style={{ fontSize: 13, fontWeight: 600, color: '#16a34a', marginBottom: 8 }}>{marginMsg}</div>}
        {stale.length > 0 ? (
          <div style={{ background: '#fff7ed', border: '1px solid #fdba74', borderRadius: 8, padding: 10, fontSize: 13, color: '#9a3412' }}>
            ⚠️ {stale.length} produit(s) ont un prix de vente qui ne suit pas la marge affichée.
            <button onClick={applyAllMargins} style={{ display: 'block', marginTop: 8, padding: '8px 12px', background: '#ea580c', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>🔄 Appliquer les marges à tout le catalogue</button>
          </div>
        ) : <div style={{ fontSize: 12, color: C.textMuted }}>✓ Tous les prix de vente du catalogue suivent ces marges (sauf marges individuelles).</div>}
        <div style={{ fontSize: 11, color: C.textMuted, marginTop: 6 }}>Changer une marge recalcule tout de suite le prix de vente des produits de la catégorie (catalogue + liste ouverte) et la partage avec l'autre téléphone. Les listes déjà sauvegardées ne changent pas.</div>
      </div>
    );
  };

  async function sendAgreement(ev) { const email = window.prompt('Courriel du client:', ev.clientEmail || ''); if (!email) return; if (!email.includes('@')) { alert('Courriel invalide'); return; } try { const r = await fetch('/api/send-agreement', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId: ev.id, clientName: ev.clientName || '', address: ev.address || '', date: ev.date || '', jobDesc: ev.notes || ev.title || '', clientEmail: email }) }); const d = await r.json(); if (d.ok) { const upd = { ...agreementMap, [ev.id]: { token: d.token, status: 'pending', email, sentAt: new Date().toISOString() } }; setAgreementMap(upd); try { localStorage.setItem('agreementMap', JSON.stringify(upd)); } catch(_e) {} alert('Entente envoy\u00e9e \u00e0 ' + email); } else { alert('Erreur: ' + (d.error || 'Inconnue')); } } catch(err) { alert('Erreur r\u00e9seau: ' + err.message); } }
  async function checkAgreementStatus(eventId) { const ag = agreementMap[eventId]; if (ag && ag.status === 'signed') return; try { const url = (ag && ag.token) ? '/api/sign-agreement?token=' + ag.token : '/api/sign-agreement?eventId=' + eventId; const r = await fetch(url); const d = await r.json(); if (d.status === 'signed') { const upd = { ...agreementMap, [eventId]: { ...ag, token: d.token || (ag && ag.token) || '', status: 'signed', signedAt: d.signedAt } }; setAgreementMap(upd); try { localStorage.setItem('agreementMap', JSON.stringify(upd)); } catch(_e) {} } else if (d.status === 'pending' && d.token && !ag) { const upd = { ...agreementMap, [eventId]: { token: d.token, status: 'pending', signedAt: null } }; setAgreementMap(upd); try { localStorage.setItem('agreementMap', JSON.stringify(upd)); } catch(_e) {} } } catch(_) {} }
  // Auto-check all pending agreements on mount
  const [catQtyMap, setCatQtyMap] = React.useState({});
  React.useEffect(() => { listSchedule.forEach(function(ev){ checkAgreementStatus(ev.id); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { registerSW(); }, []);

  // Nom affiché d'une liste dans l'Historique: client, sinon titre du rendez-vous relié, sinon description du travail
  const histLabel = (entry) => {
    if (String(entry.clientName || '').trim()) return entry.clientName;
    const ev = entry.eventId && listSchedule.find(e => e.id === entry.eventId);
    if (ev && (ev.clientName || ev.title)) return '📅 ' + (ev.clientName || ev.title);
    if (String(entry.jobDesc || '').trim()) return entry.jobDesc;
    return 'Sans client';
  };
  const saveToHistory = (items, client, job, num, bonus = 0, eventId = '') => {
    if (!items || items.length === 0) return;
    const subBase = items.reduce((s, i) => s + i.qty * i.product.sell, 0);
    const sub = subBase * (1 + bonus);
    const entry = {
      id: Date.now().toString(36),
      savedAt: new Date().toISOString(),
      clientName: client || '',
      jobDesc: job || '',
      invoiceNum: num || '',
      items,
      subtotal: sub,
      total: sub * (1 + TPS + TVQ),
      margeBonus: bonus,
      ...(eventId ? { eventId } : {}),
    };
    // Liste rouverte depuis une sauvegarde: la nouvelle sauvegarde devient la version suivante (l'originale ne change jamais)
    const base = versionBaseRef.current && headOf(listHistoryRef.current, listHistoryRef.current.find(e => e.id === versionBaseRef.current.id) || versionBaseRef.current);
    if (base) { entry.ver = verOf(base) + 1; entry.prevId = base.id; versionBaseRef.current = null; setInvoiceEditId(entry.id); }
    setInvoiceEntryId(entry.id);
    const updated = [entry, ...listHistory]; // pas de limite
    setListHistory(updated);
    localStorage.setItem('listHistory', JSON.stringify(updated));
    // Sync vers le serveur (tous les appareils)
    fetch('/api/history-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', entry }),
    }).catch(() => {}); // hors-ligne : sauvegardé localement quand même
  };

  const handleSaveInvoice = () => {
    if (!invoiceItems || invoiceItems.length === 0) return;
    const editId = invoiceEditId || (invoiceEntryId && listHistory.some(e => e.id === invoiceEntryId) ? invoiceEntryId : null); // déjà sauvegardée (ou rouverte): on met à jour la même liste, jamais de doublon
    if (editId) {
      const sub = invoiceItems.reduce((sum, i) => sum + i.qty * i.product.sell, 0) * (1 + margeBonus);
      updateHistoryEntry(editId, { items: invoiceItems, clientName, jobDesc, invoiceNum, subtotal: sub, total: sub * (1 + TPS + TVQ), margeBonus, eventId: invoiceEventId || '', updatedAt: new Date().toISOString() });
      refreshJobCosts();
    } else if (versionBaseRef.current && sameItemsAs(listHistory.find(e => e.id === versionBaseRef.current.id))) {
      // rouverte sans aucun changement: déjà sauvegardée telle quelle, pas de nouvelle version
    } else {
      const auto = invoiceEventId ? '' : autoMatchEvent();
      if (auto) setInvoiceEventId(auto);
      saveToHistory(invoiceItems, clientName, jobDesc, invoiceNum, margeBonus, invoiceEventId || auto);
    }
    setInvoiceSaved(true);
    setTimeout(() => setInvoiceSaved(false), 3000);
  };

  // « 📅 Ajouter au rendez-vous »: relie la liste en cours à un rendez-vous (ou la retire avec evId = '')
  const linkInvoiceToEvent = (evId) => {
    setInvoiceEventId(evId);
    const ev = evId ? listSchedule.find(e => e.id === evId) : null;
    let client = clientName;
    if (ev) { // client et adresse du rendez-vous, seulement s'ils sont vides
      if (!clientName.trim() && ev.clientName) { client = ev.clientName; setClientName(ev.clientName); }
      if (!jobAddress.trim() && ev.address) setJobAddress(ev.address);
    }
    const entry = invoiceEntryId && listHistory.find(e => e.id === invoiceEntryId);
    if (entry) {
      const f = { eventId: evId };
      if (ev && !String(entry.clientName || '').trim() && client) f.clientName = client;
      updateHistoryEntry(entry.id, f);
    } else if (evId && invoiceItems.length > 0) {
      saveToHistory(invoiceItems, client, jobDesc, invoiceNum, margeBonus, evId); // la liste n'était pas encore sauvegardée: on la sauvegarde reliée
    }
    refreshJobCosts();
  };

  // « 🧹 Supprimer les listes vides »: seulement les listes 100 % vides (aucun item, client, description ni rendez-vous)
  const isEmptyList = (e, all) => !(e.items || []).length && !String(e.clientName || '').trim() && !String(e.jobDesc || '').trim() && !e.eventId && !e.prevId && !all.some(o => o.prevId === e.id);
  const emptyLists = listHistory.filter(e => isEmptyList(e, listHistory));
  const purgeEmptyLists = async () => {
    const n = emptyLists.length;
    if (!n || !window.confirm(`Supprimer ${n} liste${n > 1 ? 's' : ''} 100 % vide${n > 1 ? 's' : ''} (aucun item, aucun client, aucune description, aucun rendez-vous) ?\n\nCette action est définitive.`)) return;
    try {
      const r = await fetch('/api/history-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'purgeEmpty' }) });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error || 'Erreur');
      const drop = new Set(d.ids || []);
      setListHistory(prev => { const updated = prev.filter(e => !drop.has(e.id)); try { localStorage.setItem('listHistory', JSON.stringify(updated)); } catch (e) {} return updated; });
      alert(`${d.removed} liste${d.removed > 1 ? 's' : ''} vide${d.removed > 1 ? 's' : ''} supprimée${d.removed > 1 ? 's' : ''}.`);
    } catch (err) { alert('Erreur : ' + err.message); }
  };
  const emptyCleanBtn = () => emptyLists.length > 0 && (
    <button onClick={purgeEmptyLists} style={{ width: '100%', marginBottom: 12, padding: 10, background: 'transparent', border: '1px dashed #c0392b', borderRadius: 8, color: '#c0392b', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700 }}>🧹 Supprimer les {emptyLists.length} listes vides (aucun item ni client)</button>
  );
  const deleteFromHistory = (id) => {
    setListHistory(prev => { const updated = prev.filter(e => e.id !== id); try { localStorage.setItem('listHistory', JSON.stringify(updated)); } catch (e) {} return updated; });
    // Sync suppression vers le serveur
    fetch('/api/history-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id }),
    }).catch(() => {});
  };

  // Supprime une liste de matériel sauvegardée depuis la fiche d'un rendez-vous (avec confirmation)
  const deleteListFromEvent = (entry) => {
    const n = (entry.items || []).length;
    if (!window.confirm(`Supprimer cette liste de matériel (${n} item${n > 1 ? 's' : ''}) ?\n\nCette action est définitive.`)) return;
    // Si c'est la liste ouverte dans l'onglet Facture, on la détache pour que la sauvegarde automatique ne la recrée pas
    if (invoiceEntryId === entry.id || invoiceEditId === entry.id) { setInvoiceEntryId(null); setInvoiceEditId(null); setInvoiceEventId(''); }
    deleteFromHistory(entry.id);
    refreshJobCosts();
  };

  const updateHistoryEntry = (id, fields) => {
    const updated = listHistory.map(e => e.id === id ? { ...e, ...fields } : e);
    setListHistory(updated);
    localStorage.setItem('listHistory', JSON.stringify(updated));
    fetch('/api/history-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', id, fields }),
    }).catch(() => {});
    setEditingHistoryId(null);
  };

  // Charger depuis l'historique: on rouvre la liste pour la MODIFIER (même entrée, pas de doublon).
  // « Enregistrer comme nouvelle copie » (écran de la liste) sert à repartir d'une ancienne liste comme modèle.
  const loadFromHistory = (entry) => {
    setPriceFrozen(false); notePriceChanges(entry);
    setInvoiceItems(entry.items || []);
    if (entry.clientName) setClientName(entry.clientName);
    if (entry.jobDesc) setJobDesc(entry.jobDesc);
    if (entry.invoiceNum) setInvoiceNum(entry.invoiceNum);
    setMargeBonus(entry.margeBonus || 0);
    setInvoiceSaved(false);
    setPendingReview([]);
    setInvoiceEventId(entry.eventId || '');
    versionBaseRef.current = { id: entry.id }; // l'originale reste intacte: une modification crée la version suivante
    setInvoiceEntryId(null);
    setInvoiceEditId(null);
    setTab('invoice');
  };
  // « 📄 Envoyer une soumission au client » (api/_quote.js): jamais envoyé sans toucher le bouton + confirmer
  const quoteBtn = (compact) => <QuoteButton C={C} compact={compact} items={invoiceItems} margeBonus={margeBonus} clientName={clientName} jobAddress={jobAddress} jobDesc={jobDesc} event={invoiceEventId ? listSchedule.find(e => e.id === invoiceEventId) : null} entryId={invoiceEditId || invoiceEntryId || ''} />;
  const saveAsNewCopy = () => { versionBaseRef.current = null; setPriceFrozen(false); setPriceNote(null); setInvoiceEditId(null); setInvoiceEntryId(null); setInvoiceEventId(''); setInvoiceSaved(false); };

  // Bouton « ➕ Nouvelle liste de matériel » dans un rendez-vous: la prochaine liste (Notes → Analyser) y sera reliée d'office
  const pendingLinkRef = useRef(null);
  // La liste en cours est-elle identique à sa sauvegarde dans l'historique? (alors rien à perdre en la remplaçant)
  const sameAsEntry = (entry) => !!entry && JSON.stringify(entry.items || []) === JSON.stringify(invoiceItems) && (entry.margeBonus || 0) === margeBonus && (entry.clientName || '') === clientName && (entry.jobDesc || '') === jobDesc && (entry.invoiceNum || '') === invoiceNum && (entry.eventId || '') === (invoiceEventId || '');
  // Même matériel et mêmes prix qu'une sauvegarde (sert à ne pas créer de nouvelle version d'une liste rouverte sans changement)
  const sameItemsAs = (entry) => !!entry && JSON.stringify(entry.items || []) === JSON.stringify(invoiceItems) && (entry.margeBonus || 0) === margeBonus;
  const currentListIsSaved = () => sameAsEntry(invoiceEntryId ? listHistory.find(e => e.id === invoiceEntryId) : null) || (!invoiceEntryId && !!versionBaseRef.current && sameItemsAs(listHistory.find(e => e.id === versionBaseRef.current.id)));
  // Doublons: deux listes d'un même rendez-vous avec exactement le même contenu → on garde une seule (jamais une liste déjà déduite du stock)
  React.useEffect(() => {
    const groups = {};
    const inChain = supersededIds(listHistory);
    listHistory.forEach(e => { if (e && e.eventId && (e.items || []).length && !e.prevId && !inChain.has(e.id)) { const k = [e.eventId, e.clientName || '', e.margeBonus || 0, JSON.stringify(e.items)].join('|'); (groups[k] = groups[k] || []).push(e); } });
    const dups = Object.values(groups).filter(g => g.length > 1);
    if (!dups.length) return;
    const t = setTimeout(async () => {
      let moves = [];
      try { const r = await fetch('/api/catalog-data?stock=1&moves=1'); const m = await r.json(); if (Array.isArray(m)) moves = m; else return; } catch (e) { return; }
      const used = new Set(moves.map(m => m.ref));
      dups.forEach(g => {
        const sorted = [...g].sort((a, b) => String(a.savedAt || '').localeCompare(String(b.savedAt || '')));
        const keep = sorted.find(e => used.has(e.id)) || sorted.find(e => e.id === invoiceEntryId) || sorted[0];
        sorted.filter(e => e.id !== keep.id && !used.has(e.id)).forEach(e => {
          if (invoiceEntryId === e.id) setInvoiceEntryId(keep.id);
          if (invoiceEditId === e.id) setInvoiceEditId(keep.id);
          deleteFromHistory(e.id);
        });
      });
      refreshJobCosts();
    }, 2500);
    return () => clearTimeout(t);
  }, [listHistory]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sauvegarde automatique d'une liste reliée à un rendez-vous (elle apparaît dans le rendez-vous sans appuyer sur « Sauvegarder »)
  const listHistoryRef = useRef(listHistory); listHistoryRef.current = listHistory;
  const liveHistory = React.useMemo(() => currentLists(listHistory), [listHistory]); // dernières versions seulement
  React.useEffect(() => {
    if (!invoiceEventId || invoiceItems.length === 0) return;
    const t = setTimeout(() => {
      if (!invoiceEntryId && versionBaseRef.current && sameItemsAs(listHistoryRef.current.find(e => e.id === versionBaseRef.current.id))) return; // rouverte sans changement: pas de nouvelle version
      if (!invoiceEntryId) { saveToHistory(invoiceItems, clientName, jobDesc, invoiceNum, margeBonus, invoiceEventId); refreshJobCosts(); return; }
      const entry = listHistoryRef.current.find(e => e.id === invoiceEntryId);
      if (!entry || sameAsEntry(entry)) return;
      const sub = invoiceItems.reduce((sum, i) => sum + i.qty * i.product.sell, 0) * (1 + margeBonus);
      updateHistoryEntry(entry.id, { items: invoiceItems, clientName, jobDesc, invoiceNum, subtotal: sub, total: sub * (1 + TPS + TVQ), margeBonus, eventId: invoiceEventId, updatedAt: new Date().toISOString() });
      refreshJobCosts();
    }, 1500);
    return () => clearTimeout(t);
  }, [invoiceItems, clientName, jobDesc, invoiceNum, margeBonus, invoiceEventId, invoiceEntryId]); // eslint-disable-line react-hooks/exhaustive-deps
  const newListForEvent = (ev) => {
    if (invoiceItems.length > 0 && !currentListIsSaved() && !window.confirm('La liste en cours n\'est pas sauvegardée. La remplacer par une nouvelle liste pour ce rendez-vous?')) return;
    setInvoiceItems([]); setPendingReview([]); setInvoiceSaved(false); setMargeBonus(0); setJobDesc(''); setInvoiceNum('001'); setPriceFrozen(false); setPriceNote(null); versionBaseRef.current = null;
    setClientName(ev.clientName || ''); setJobAddress(ev.address || '');
    pendingLinkRef.current = { id: ev.id, at: Date.now() };
    setInvoiceEventId(ev.id); setInvoiceEntryId(null); setInvoiceEditId(null);
    setTab('parse');
  };
  // Liste sauvegardée sans rendez-vous: si UN seul rendez-vous proche (-7 / +14 jours) porte le même client, on la relie d'office
  const autoMatchEvent = () => {
    const nz = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
    const c = nz(clientName); if (c.length < 3) return '';
    const day = (d) => Math.floor(new Date(d + 'T12:00:00').getTime() / 86400000);
    const t = day(new Date().toLocaleDateString('en-CA'));
    const hits = listSchedule.filter((e) => e.status !== 'cancelled' && e.date && nz(e.clientName).length >= 3 && (nz(e.clientName) === c || nz(e.clientName).includes(c) || c.includes(nz(e.clientName))) && day(e.date) - t >= -7 && day(e.date) - t <= 14);
    return hits.length === 1 ? hits[0].id : '';
  };

  // Rouvre une liste de matériel reliée à un rendez-vous (depuis la fiche du rendez-vous) pour voir le détail et la modifier
  const openListFromEvent = (entry, ev) => {
    setPriceFrozen(false); notePriceChanges(entry);
    setInvoiceItems(entry.items || []);
    setClientName(entry.clientName || (ev && ev.clientName) || '');
    setJobDesc(entry.jobDesc || '');
    setJobAddress((ev && ev.address) || '');
    setInvoiceNum(entry.invoiceNum || '001');
    setMargeBonus(entry.margeBonus || 0);
    setInvoiceSaved(false);
    setPendingReview([]);
    setInvoiceEventId(entry.eventId || (ev && ev.id) || '');
    versionBaseRef.current = { id: entry.id };
    setInvoiceEntryId(null);
    setInvoiceEditId(null);
    setTab('invoice');
  };

  const handleParse = async () => {
    if (!notesText.trim()) return;
    setParsing(true);
    setParseError(null);
    setPendingReview([]);
    const pl = pendingLinkRef.current; pendingLinkRef.current = null;
    setInvoiceEventId(pl && Date.now() - pl.at < 2 * 3600 * 1000 ? pl.id : ''); setInvoiceEntryId(null); setInvoiceEditId(null); // nouvelle liste: reliée seulement si lancée depuis un rendez-vous
    try {
      const parsed = await parseNotesWithAI(notesText, customProducts);
      const allProducts = { ...PRODUCTS, ...customProducts };
      const confident = [];
      const uncertain = [];

      parsed.forEach(i => {
        const qty = i.qty || 1;
        if (!i.matches || i.matches.length === 0) {
          // rien trouvé dans le catalogue interne: on l'affiche quand même (propositions des fournisseurs)
          uncertain.push({ id: Math.random().toString(36).slice(2), note: i.note, qty, confidence: 0, matches: [] });
          return;
        }
        const confidence = i.confidence || 0;
        const best = i.matches[0];

        if (confidence >= 0.85 && allProducts[String(best.code)]) {
          confident.push({
            id: Math.random().toString(36).slice(2),
            product: allProducts[String(best.code)],
            qty,
            note: i.note,
          });
        } else {
          // needs user review
          uncertain.push({
            id: Math.random().toString(36).slice(2),
            note: i.note,
            qty,
            confidence,
            matches: i.matches.filter(m => allProducts[String(m.code)]).map(m => ({
              ...m,
              product: allProducts[String(m.code)]
            })),
          });
        }
      });

      // Merge duplicate product codes (sum quantities)
      const merged = [];
      const codeMap = {};
      confident.forEach(item => {
        const key = String(item.product.code);
        if (codeMap[key] !== undefined) {
          merged[codeMap[key]].qty += item.qty;
        } else {
          codeMap[key] = merged.length;
          merged.push({ ...item });
        }
      });
      setInvoiceItems(merged);
      // Même note (mêmes propositions) plusieurs fois: une seule question, quantités additionnées
      const normNote = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^\s*\d+([.,]\d+)?\s*(x|×)?\s*/, '').replace(/\s+/g, ' ').trim();
      const uniqUncertain = [];
      const seenU = {};
      uncertain.forEach(u => {
        const key = normNote(u.note) + '|' + u.matches.map(m => m.code).join(','); // même texte ET mêmes propositions
        if (seenU[key] !== undefined) { const t = uniqUncertain[seenU[key]]; t.qty = (parseFloat(t.qty) || 0) + (parseFloat(u.qty) || 0); }
        else { seenU[key] = uniqUncertain.length; uniqUncertain.push({ ...u }); }
      });
      if (uniqUncertain.length > 0) {
        setPendingReview(uniqUncertain);
      } else if (confident.length > 0) {
        saveToHistory(confident, clientName, jobDesc, invoiceNum);
        setTab("invoice");
      }
    } catch (e) {
      setParseError("Erreur de parsing: " + e.message);
    }
    setParsing(false);
  };

  // Refs toujours à jour: une confirmation qui arrive après une attente (création de produit) ne doit pas
  // repartir d'une vieille copie de la liste (sinon l'item confirmé réapparaît ou un autre revient)
  const pendingReviewRef = useRef(pendingReview); pendingReviewRef.current = pendingReview;
  const invoiceItemsRef = useRef(invoiceItems); invoiceItemsRef.current = invoiceItems;
  const finishReview = (remaining, items) => {
    pendingReviewRef.current = remaining;
    setPendingReview(remaining);
    if (remaining.length === 0 && items.length > 0) {
      saveToHistory(items, clientName, jobDesc, invoiceNum);
      setTab("invoice");
    }
  };
  const confirmReviewItem = (reviewId, selectedCode, newProduct) => {
    const allProducts = { ...PRODUCTS, ...customProducts };
    if (newProduct) allProducts[String(selectedCode)] = newProduct; // produit tout juste créé (l'état n'est pas encore à jour)
    const cur = pendingReviewRef.current;
    const item = cur.find(r => r.id === reviewId);
    const product = allProducts[String(selectedCode)];
    if (!item || !product) return; // déjà confirmé (double clic): rien à faire
    // Même produit déjà dans la liste: on additionne la quantité au lieu d'ajouter une 2e ligne
    const prev = invoiceItemsRef.current;
    const same = prev.find(i => i.product && String(i.product.code) === String(product.code));
    const items = same
      ? prev.map(i => i === same ? { ...i, qty: (parseFloat(i.qty) || 0) + (parseFloat(item.qty) || 0) } : i)
      : [...prev, { id: Math.random().toString(36).slice(2), product, qty: item.qty, note: item.note }];
    invoiceItemsRef.current = items;
    setInvoiceItems(items);
    finishReview(cur.filter(r => r.id !== reviewId), items);
  };

  const skipReviewItem = (reviewId) => {
    const cur = pendingReviewRef.current;
    if (!cur.some(r => r.id === reviewId)) return;
    finishReview(cur.filter(r => r.id !== reviewId), invoiceItemsRef.current);
  };

  const updateQty = (id, val) => {
    // Store raw string while typing so "2." doesn't get wiped mid-entry
    setInvoiceItems(prev => prev.map(i => i.id === id ? { ...i, qty: val } : i));
  };

  const commitQty = (id, val) => {
    // On blur, convert to final float
    const num = Math.max(0, parseFloat(val) || 0);
    setInvoiceItems(prev => prev.map(i => i.id === id ? { ...i, qty: num } : i));
  };

  const removeItem = (id) => setInvoiceItems(prev => prev.filter(i => i.id !== id));

  const addProduct = (code, qty = 1) => {
    const k = String(code);
    const p = (PRODUCTS[k] || customProducts[k]) ? { ...(PRODUCTS[k] || {}), ...(customProducts[k] || {}) } : null; // version modifiée du catalogue (coût/prix) en priorité
    if (!p) return;
    const existing = invoiceItems.find(i => i.product.code === p.code);
    if (existing) {
      setInvoiceItems(prev => prev.map(i => i.id === existing.id ? { ...i, qty: Number(i.qty) + qty } : i));
    } else {
      setInvoiceItems(prev => [...prev, { id: Math.random().toString(36).slice(2), product: p, qty, note: "" }]);
    }
  };

  const allProducts = Object.values({ ...PRODUCTS, ...customProducts });

  const saveCustomProduct = () => {
    setAddError('');
    const code = newProduct.code.trim();
    const cost = parseFloat(newProduct.cost);
    if (!code) return setAddError('Code requis');
    if (!newProduct.name.trim()) return setAddError('Nom requis');
    if (!cost || cost <= 0) return setAddError('Coût invalide');
    if (PRODUCTS[code] || customProducts[code]) return setAddError('Ce code existe déjà');
    const margin = categoryMargins[newProduct.category] ?? DEFAULT_MARGINS[newProduct.category] ?? 0.30;
    const product = { code, name: newProduct.name.trim(), dim: newProduct.dim.trim(), category: newProduct.category, cost };
    const rc0 = ringOf(product); if (rc0 > 0) product.ringCost = rc0;
    product.sell = getSellPrice(cost, newProduct.category, null, rc0);
    const updated = { ...customProducts, [code]: product };
    setCustomProducts(updated);
    localStorage.setItem('customProducts', JSON.stringify(updated));
    setNewProduct({ code: '', name: '', dim: '', category: 'ROUGH ABS', cost: '' });
    setShowAddForm(false);
    // Sync vers le serveur (tous les appareils)
    fetch('/api/catalog-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save', product }),
    }).catch(() => {});
  };

  const startEdit = (p) => {
    setEditingCode(String(p.code));
    setEditForm({ name: p.name, dim: p.dim, category: p.category, cost: p.cost, overrideMargin: p.overrideMargin != null ? String(Math.round(p.overrideMargin * 100)) : '' });
  };

  const saveEdit = (code) => {
    const cost = parseFloat(editForm.cost);
    if (!editForm.name.trim() || !cost || cost <= 0) return;
    // overrideMargin is stored as a percentage string (e.g. "25" = 25%) — divide by 100 to get decimal
    const overrideMargin = editForm.overrideMargin !== '' && editForm.overrideMargin != null
      ? parseFloat(editForm.overrideMargin) / 100
      : null;
    const product = { ...(PRODUCTS[code] || {}), ...customProducts[code], code: parseInt(code), name: editForm.name.trim(), dim: editForm.dim.trim(), category: editForm.category, cost, overrideMargin };
    const rcE = ringOf(product); if (rcE > 0) product.ringCost = rcE; else delete product.ringCost;
    const sell = getSellPrice(cost, editForm.category, overrideMargin, rcE); product.sell = sell;
    const updated = { ...customProducts, [code]: product };
    setCustomProducts(updated);
    localStorage.setItem('customProducts', JSON.stringify(updated));
    setEditingCode(null);
    // Sync vers le serveur (tous les appareils)
    fetch('/api/catalog-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save', product }),
    }).catch(() => {});
  };

  // Met à jour le coût d'un produit du catalogue (depuis les derniers prix payés aux fournisseurs)
  const updateProductCost = (code, newCost) => {
    const key = String(code);
    const base = { ...(PRODUCTS[key] || {}), ...(customProducts[key] || {}) };
    if (!base.name || !(newCost > 0)) return false;
    const cost = Math.round(newCost * 100) / 100;
    const rcU = ringOf(base);
    const sell = getSellPrice(cost, base.category, base.overrideMargin, rcU);
    const product = { ...base, cost, sell };
    if (rcU > 0) product.ringCost = rcU; else delete product.ringCost;
    const updated = { ...customProducts, [key]: product };
    setCustomProducts(updated);
    localStorage.setItem('customProducts', JSON.stringify(updated));
    // la liste ouverte garde une copie du produit: on la met à jour tout de suite (nouveau coût et prix de vente)
    fetch('/api/catalog-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save', product }),
    }).catch(() => {});
    return { cost, sell };
  };

  // Crée un produit du catalogue à partir d'une ligne de facture fournisseur (depuis la page des écarts)
  const createProductFromSupplier = ({ name, dim, category, cost }) => {
    const c = Math.round(parseFloat(cost) * 100) / 100;
    if (!name || !name.trim() || !(c > 0)) return false;
    const nums = Object.keys({ ...PRODUCTS, ...customProducts }).map((k) => parseInt(k, 10)).filter((n) => !isNaN(n));
    const code = String(Math.max(0, ...nums) + 1);
    const product = { code, name: name.trim(), dim: (dim || '').trim(), category: category || 'NOUVEAUX ITEMS', cost: c };
    const rcN = ringOf(product); if (rcN > 0) product.ringCost = rcN;
    product.sell = getSellPrice(c, product.category, null, rcN);
    const updated = { ...customProducts, [code]: product };
    setCustomProducts(updated);
    localStorage.setItem('customProducts', JSON.stringify(updated));
    fetch('/api/catalog-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'save', product }) }).catch(() => {});
    return product;
  };

  // Propositions du catalogue fournisseur sous un item « à confirmer » (créer le produit au coût payé, ou choisir celui déjà au catalogue)
  const renderSuggest = (r) => (
    <SupplierSuggest C={C} note={r.note} rows={supplierRows} products={{ ...PRODUCTS, ...customProducts }} categories={Object.keys(CAT_COLORS)} onCreateProduct={createProductFromSupplier} onPick={(code, prod) => confirmReviewItem(r.id, code, prod)} />
  );

  const deleteCustomProduct = (code) => {
    const updated = { ...customProducts };
    delete updated[code];
    setCustomProducts(updated);
    localStorage.setItem('customProducts', JSON.stringify(updated));
    // Sync suppression vers le serveur
    fetch('/api/catalog-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', code }),
    }).catch(() => {});
  };
  const cats = ["ALL", ...new Set(allProducts.map(p => p.category))];
  const filtered = allProducts.filter(p => {
    const matchCat = selectedCat === "ALL" || p.category === selectedCat;
    const matchSearch = !searchTerm || hasAllWords(p.name + ' ' + p.code, wordsOf(searchTerm));
    const matchGap = !gapOnly || !!gapOf(supplierIndex, p);
    return matchCat && matchSearch && matchGap;
  });

  const supplierMatches = (tab === 'catalog' && searchTerm.trim()) ? searchSupplierRows(supplierRows, searchTerm) : [];
  const catSearching = !!searchTerm.trim();
  const fournCat = () => <CatalogueFournisseurs C={C} catalog={{ ...PRODUCTS, ...customProducts }} onUpdateCost={updateProductCost} onCreateProduct={createProductFromSupplier} categories={Object.keys(CAT_COLORS)} qExt={searchTerm} onQExt={setSearchTerm} />;
  const catToggle = () => <CatalogSections C={C} section={catSection} onSection={setCatSection} searching={catSearching} internalCount={filtered.length} supplierCount={supplierMatches.length} />;
  const supGroup = () => (catSection === 'tout' && catSearching) ? <SupplierGroup C={C} matches={supplierMatches} loading={!supplierRows} onSeeAll={() => setCatSection('fournisseurs')} /> : null;

  const gapLowCount = supplierIndex ? allProducts.filter((p) => { const g = gapOf(supplierIndex, p); return g && g.pct > 0; }).length : 0;
  const gapHighCount = supplierIndex ? allProducts.filter((p) => { const g = gapOf(supplierIndex, p); return g && g.pct < 0; }).length : 0;

  // Load rapport data when rapport tab is selected
    useEffect(() => {
      if (tab !== 'rapport') return;
      setRapportLoading(true);
      const now = new Date();
      const jan1 = new Date(now.getFullYear(), 0, 1);
      const week = Math.ceil(((now - jan1) / 86400000 + jan1.getDay() + 1) / 7);
      const wKey = 'report_' + now.getFullYear() + '_' + String(week).padStart(2, '0');
      const normalize = (d) => {
        if (!d || typeof d !== 'object') return null;
        if (Array.isArray(d.items)) return d;
        if (Array.isArray(d)) return { items: d };
        const arr = Object.values(d).filter(v => v && typeof v === 'object' && v.code);
        return arr.length > 0 ? { items: arr } : null;
      };
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      fetch('/api/report-data?key=' + wKey, { method: 'GET', signal: ctrl.signal })
        .then(r => { clearTimeout(timer); return r.json(); })
        .then(d => { setRapportData(normalize(d)); setRapportLoading(false); })
        .catch(() => {
          clearTimeout(timer);
          try {
            const local = JSON.parse(localStorage.getItem(wKey) || '{}');
            setRapportData(normalize(local));
          } catch(e) { setRapportData(null); }
          setRapportLoading(false);
        });
    }, [tab]);

  const saveToWeeklyReport = async () => {
    if (invoiceItems.length === 0) return;
    const weekKey = (() => {
      const now = new Date();
      const jan1 = new Date(now.getFullYear(), 0, 1);
      const week = Math.ceil(((now - jan1) / 86400000 + jan1.getDay() + 1) / 7);
      return `report_${now.getFullYear()}_${String(week).padStart(2, '0')}`;
    })();

    // Build items map
    const items = {};
    invoiceItems.forEach(item => {
      const code = String(item.product.code);
      if (items[code]) {
        items[code].qty += parseFloat(item.qty) || 0;
      } else {
        items[code] = {
          code: item.product.code,
          name: item.product.name,
          dim: item.product.dim,
          category: item.product.category,
          qty: parseFloat(item.qty) || 0,
        };
      }
    });

    // Always save locally as backup (works offline)
    try {
      const local = JSON.parse(localStorage.getItem(weekKey) || '{}');
      Object.entries(items).forEach(([code, item]) => {
        if (local[code]) { local[code].qty += item.qty; } else { local[code] = item; }
      });
      localStorage.setItem(weekKey, JSON.stringify(local));
    } catch(_) {}

    // Sync to server (cross-device: phone + computer + associate)
    try {
      const res = await fetch(`/api/report-data?key=${weekKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      if (!res.ok) throw new Error('Erreur serveur');
      setSaveStatus('✅ Ajouté au rapport de la semaine!');
    } catch(e) {
      // Server sync failed but local backup succeeded
      setSaveStatus('✅ Sauvegardé localement (synchro hors ligne)');
    }
    setTimeout(() => setSaveStatus(null), 3000);
  };

  const printInvoice = () => {
    // Le sous-total PDF inclut silencieusement la marge bonus (non affichée au client).
    // Un rabais de marge (négatif) est affiché au client comme « Rabais de volume » : prix pleins + ligne de rabais.
    const upMul = 1 + Math.max(0, margeBonus);
    const volDisc = margeBonus < 0 ? -margeBonus : 0;
    const subBase = invoiceItems.reduce((s, i) => s + i.qty * i.product.sell, 0) * upMul;
    const volAmt = subBase * volDisc;
    const sub = subBase - volAmt;
    const tpsAmt = sub * TPS;
    const tvqAmt = sub * TVQ;
    const tot = sub + tpsAmt + tvqAmt;

    const rows = invoiceItems.map(item => `
      <tr>
        <td>${item.product.name}</td>
        <td>${item.product.dim}</td>
        <td style="text-align:center">${item.qty}</td>
        <td style="text-align:right">${fmt(item.product.sell * upMul)}</td>
        <td style="text-align:right">${fmt(item.qty * item.product.sell * upMul)}</td>
      </tr>`).join('');

    const logoUrl = window.location.origin + (process.env.PUBLIC_URL || '') + '/logo.svg';
    const html = `<!DOCTYPE html><html><head>
      <meta charset="utf-8"/>
      <title>Facture ${invoiceNum}</title>
      <style>
        *{box-sizing:border-box;margin:0;padding:0}
        body{font-family:Arial,sans-serif;padding:32px 36px;color:#1a1a1a;font-size:13px}
        .top{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;padding-bottom:18px;border-bottom:3px solid #0c2240}
        .top-logo img{height:240px;width:auto;display:block}
        .top-info{text-align:right}
        .top-info .facture-num{font-size:22px;font-weight:700;color:#0c2240;margin-bottom:4px}
        .top-info .date{font-size:12px;color:#888;margin-bottom:10px}
        .client-block{font-size:13px;color:#333;line-height:1.6}
        .client-block strong{color:#0c2240}
        .section-title{font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#0c2240;margin:20px 0 8px}
        table{width:100%;border-collapse:collapse}
        th{background:#0c2240;color:white;padding:9px 8px;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.5px}
        th:last-child,th:nth-child(4){text-align:right}
        th:nth-child(3){text-align:center}
        td{padding:8px;border-bottom:1px solid #e5e7eb;font-size:13px}
        tr:last-child td{border-bottom:none}
        tr:nth-child(even){background:#f9fafb}
        .totals{margin-top:16px;display:flex;justify-content:flex-end}
        .totals-box{min-width:240px}
        .totals-row{display:flex;justify-content:space-between;padding:5px 0;font-size:13px;color:#555;border-bottom:1px solid #e5e7eb}
        .totals-row:last-child{border-bottom:none}
        .grand-total{background:#0c2240;color:white;padding:12px 16px;border-radius:6px;display:flex;justify-content:space-between;font-size:15px;font-weight:700;margin-top:10px}
      </style>
    </head><body>
      <div class="top">
        <div class="top-logo"><img src="${logoUrl}" alt="Révolution Plomberie"/></div>
        <div class="top-info">
          <div class="facture-num">Facture #${invoiceNum}</div>
          <div class="date">${new Date().toLocaleDateString('fr-CA', { year:'numeric', month:'long', day:'numeric' })}</div>
          <div class="client-block">
            ${clientName ? `<div><strong>Client :</strong> ${clientName}</div>` : ''}
            ${jobAddress ? `<div><strong>Adresse :</strong> ${jobAddress}</div>` : ''}
            ${jobDesc ? `<div><strong>Travaux :</strong> ${jobDesc}</div>` : ''}
          </div>
        </div>
      </div>
      <div class="section-title">Ventilation des matériaux</div>
      <table>
        <thead><tr>
          <th>Article</th><th>Dim.</th>
          <th style="text-align:center">Qté</th>
          <th style="text-align:right">Prix unit.</th>
          <th style="text-align:right">Total</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="totals">
        <div class="totals-box">
          ${volAmt > 0 ? `<div class="totals-row"><span>Sous-total avant rabais</span><span>${fmt(subBase)}</span></div>
          <div class="totals-row" style="color:#b91c1c;font-weight:700"><span>Rabais de volume (${Math.round(volDisc * 100)} %)</span><span>−${fmt(volAmt)}</span></div>` : ''}
          <div class="totals-row"><span>Sous-total</span><span>${fmt(sub)}</span></div>
          <div class="totals-row"><span>TPS (5 %)</span><span>${fmt(tpsAmt)}</span></div>
          <div class="totals-row"><span>TVQ (9,975 %)</span><span>${fmt(tvqAmt)}</span></div>
          <div class="grand-total"><span>TOTAL</span><span>${fmt(tot)}</span></div>
        </div>
      </div>
    </body></html>`;

    // Iframe hors écran (pas « visibility:hidden » ni 0×0: iOS récent n'imprime alors rien).
    // Si l'impression échoue, on ouvre la facture dans un onglet (Partager → Imprimer / PDF).
    // iPhone/iPad: l'impression dans un iframe est ignorée en silence (surtout dans l'app installée) et window.open
    // n'est permis que pendant le toucher → on ouvre tout de suite la facture dans un onglet avec un bouton « Imprimer / PDF ».
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIOS) {
      const bar = '<style>@media print{.ios-bar{display:none!important}}</style><div class="ios-bar" style="position:sticky;top:0;background:#0c2240;padding:10px;text-align:center"><button onclick="window.print()" style="padding:12px 22px;font-size:16px;font-weight:700;border:none;border-radius:8px;background:#1a6bb5;color:#fff">🖨️ Imprimer / PDF</button></div>';
      const page = html.replace('<body>', '<body>' + bar);
      try {
        const url = URL.createObjectURL(new Blob([page], { type: 'text/html;charset=utf-8' }));
        const w = window.open(url, '_blank');
        if (!w) window.location.href = url;
      } catch (e) { window.location.href = 'data:text/html;charset=utf-8,' + encodeURIComponent(page); }
      return;
    }
    const openFallback = () => {
      try {
        const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
        window.open(url, '_blank');
      } catch (e) { /* rien de plus à faire */ }
    };
    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:none;opacity:0;pointer-events:none;';
      document.body.appendChild(iframe);
      iframe.contentDocument.open();
      iframe.contentDocument.write(html);
      iframe.contentDocument.close();
      setTimeout(() => {
        try {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
        } catch (e) { openFallback(); }
        setTimeout(() => { try { document.body.removeChild(iframe); } catch (e) {} }, 60000);
      }, 500);
    } catch (e) { openFallback(); }
  };

  // « 📲 Enregistrer la facture (PDF) »: liste ouverte (onglet Liste) ou liste sauvegardée (Historique)
  const pdfData = (e, date) => {
    const ev = e.eventId ? listSchedule.find(x => x.id === e.eventId) : null;
    return { items: e.items || [], margeBonus: e.margeBonus || 0, clientName: e.clientName || (ev && (ev.clientName || ev.title)) || '', address: e.address || (ev && ev.address) || '', jobDesc: e.jobDesc || '', num: e.invoiceNum || '', date };
  };
  const pdfBtn = (style) => <InvoicePdfButton label="📲 Enregistrer la facture (PDF)" disabled={invoiceItems.length === 0} style={style} onSave={handleSaveInvoice}
    getInvoice={() => pdfData({ items: invoiceItems, margeBonus, clientName, address: jobAddress, jobDesc, invoiceNum, eventId: invoiceEventId }, new Date())} />;
  const pdfHistBtn = (entry, style) => <InvoicePdfButton label="📲 PDF" style={style} getInvoice={() => pdfData(entry, new Date(entry.savedAt))} />;

  const C = THEMES[themeName] || THEMES.blue;

  // Connexion vérifiée par le serveur (cookie de session 30 jours). authed: null = vérification en cours
  const [authed, setAuthed] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/catalog-data?auth=me')
      .then(r => { if (alive) setAuthed(r.ok); })
      .catch(() => { // hors-ligne: on garde l'accès si une connexion récente a eu lieu
        try { const d = JSON.parse(localStorage.getItem('plomb_auth') || 'null'); if (alive) setAuthed(!!d && (Date.now() - d.ts) < 7 * 24 * 3600 * 1000); }
        catch (e) { if (alive) setAuthed(false); }
      });
    const onUnauth = () => setAuthed(false);
    window.addEventListener('plomb-unauth', onUnauth);
    return () => { alive = false; window.removeEventListener('plomb-unauth', onUnauth); };
  }, []);
  // Prix Home Depot préchargés dès l'ouverture (la fiche d'un produit les affiche sans attendre)
  useEffect(() => { if (!authed) return; const t = setTimeout(() => loadHdRefs(), 2500); return () => clearTimeout(t); }, [authed]);
  const doLogout = () => {
    localStorage.removeItem('plomb_auth');
    fetch('/api/catalog-data?auth=logout', { method: 'POST' }).catch(() => {}).finally(() => setAuthed(false));
  };
  const [showAccounts, setShowAccounts] = useState(false); // menu 🔒: comptes + déconnexion
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [mobileView, setMobileView] = useState('mobile'); // 'mobile' | 'desktop'
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Refs pour les timers de retry (évite les fuites mémoire)
  const catalogRetryRef  = useRef(null);
  const historyRetryRef  = useRef(null);
  const scheduleRetryRef = useRef(null);

  // Sync catalogue — serveur = source de vérité (multi-utilisateurs)
  const syncCatalog = useCallback(() => {
    if (catalogRetryRef.current) { clearTimeout(catalogRetryRef.current); catalogRetryRef.current = null; }
    setCatalogSync('sync');
    fetch('/api/catalog-data?margins=1').then(r => r.ok ? r.json() : null).then(m => {
      if (m && typeof m === 'object' && Object.keys(m).length) {
        if (marginTimerRef.current) return; // changement en cours sur cet appareil
        setCategoryMargins(prev => { const next = { ...prev, ...m }; localStorage.setItem('categoryMargins', JSON.stringify(next)); return next; });
      } else if (m === null) {
        try { const local = JSON.parse(localStorage.getItem('categoryMargins') || 'null'); if (local) fetch('/api/catalog-data?margins=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ margins: local }) }).catch(() => {}); } catch (e) {}
      }
    }).catch(() => {});
    fetch('/api/catalog-data')
      .then(r => r.ok ? r.json() : null)
      .then(serverCatalog => {
        if (!serverCatalog || typeof serverCatalog !== 'object') {
          setCatalogSync('offline');
          catalogRetryRef.current = setTimeout(() => syncCatalog(), 30000);
          return;
        }
        setCustomProducts(prev => {
          const merged = { ...prev, ...serverCatalog };
          localStorage.setItem('customProducts', JSON.stringify(merged));
          const localOnly = Object.values(prev).filter(p => !serverCatalog[String(p.code)]);
          localOnly.forEach(product => {
            fetch('/api/catalog-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'save', product }) }).catch(() => {});
          });
          return merged;
        });
        setCatalogSync('ok');
        setTimeout(() => setCatalogSync(null), 2500);
      })
      .catch(() => {
        setCatalogSync('offline');
        catalogRetryRef.current = setTimeout(() => syncCatalog(), 30000);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { syncCatalog(); }, [syncCatalog]);
  useEffect(() => {
    const interval = setInterval(() => { if (document.visibilityState === 'visible') syncCatalog(); }, 300000); // pas de relecture quand l'app est cachée (économise le CPU Vercel)
    return () => { clearInterval(interval); if (catalogRetryRef.current) clearTimeout(catalogRetryRef.current); };
  }, [syncCatalog]);

  // Sync historique — fusion serveur + local
  const syncHistory = useCallback(() => {
    if (historyRetryRef.current) { clearTimeout(historyRetryRef.current); historyRetryRef.current = null; }
    setHistorySync('sync');
    fetch('/api/history-data')
      .then(r => r.ok ? r.json() : null)
      .then(serverHistory => {
        if (!Array.isArray(serverHistory)) {
          setHistorySync('offline');
          historyRetryRef.current = setTimeout(() => syncHistory(), 30000);
          return;
        }
        setListHistory(prev => {
          const serverIds = new Set(serverHistory.map(e => e.id));
          // Entrées locales absentes du serveur → on les pousse au serveur
          prev.filter(e => e && e.id && !serverIds.has(e.id)).forEach(entry => {
            fetch('/api/history-data', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'add', entry }),
            }).catch(() => {});
          });
          const map = new Map();
          [...prev, ...serverHistory].forEach(e => { if (e && e.id) map.set(e.id, e); });
          const merged = [...map.values()].sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
          localStorage.setItem('listHistory', JSON.stringify(merged));
          return merged;
        });
        setHistorySync('ok');
        setTimeout(() => setHistorySync(null), 2500);
      })
      .catch(() => {
        setHistorySync('offline');
        historyRetryRef.current = setTimeout(() => syncHistory(), 30000);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { syncHistory(); }, [syncHistory]);
  useEffect(() => {
    const interval = setInterval(() => { if (document.visibilityState === 'visible') syncHistory(); }, 300000); // pas de relecture quand l'app est cachée (économise le CPU Vercel)
    return () => { clearInterval(interval); if (historyRetryRef.current) clearTimeout(historyRetryRef.current); };
  }, [syncHistory]);

  // ── SYNC HORAIRE ───────────────────────────────────────────────────────────
  const syncSchedule = useCallback(() => {
    if (scheduleRetryRef.current) { clearTimeout(scheduleRetryRef.current); scheduleRetryRef.current = null; }
    setScheduleSync('sync');
    fetch('/api/schedule-data')
      .then(r => r.ok ? r.json() : null)
      .then(serverData => {
        if (!Array.isArray(serverData)) {
          setScheduleSync('offline');
          scheduleRetryRef.current = setTimeout(() => syncSchedule(), 30000);
          return;
        }
        setListSchedule(prev => {
          const serverIds = new Set(serverData.map(e => e.id));
          prev.filter(e => e && e.id && !serverIds.has(e.id)).forEach(ev => {
            fetch('/api/schedule-data', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'add', event:ev, silent:true }) }).catch(()=>{});
          });
          const map = new Map();
          [...prev, ...serverData].forEach(e => { if (e && e.id) map.set(e.id, e); });
          const merged = [...map.values()].sort((a,b) => new Date(a.date+'T'+(a.time||'00:00')) - new Date(b.date+'T'+(b.time||'00:00')));
          localStorage.setItem('listSchedule', JSON.stringify(merged));
          return merged;
        });
        setScheduleSync('ok');
        setTimeout(() => setScheduleSync(null), 2500);
      })
      .catch(() => { setScheduleSync('offline'); scheduleRetryRef.current = setTimeout(() => syncSchedule(), 30000); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { syncSchedule(); }, [syncSchedule]);
  // Retour dans l'app (onglet/app redevenu visible): une relecture tout de suite si la dernière date de plus de 2 min
  const lastBgSyncRef = useRef(0);
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastBgSyncRef.current < 120000) return;
      lastBgSyncRef.current = Date.now();
      syncCatalog(); syncHistory(); syncSchedule();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [syncCatalog, syncHistory, syncSchedule]);
  useEffect(() => {
    const interval = setInterval(() => { if (document.visibilityState === 'visible') syncSchedule(); }, 120000); // pas de relecture quand l'app est cachée (économise le CPU Vercel)
    return () => { clearInterval(interval); if (scheduleRetryRef.current) clearTimeout(scheduleRetryRef.current); };
  }, [syncSchedule]);



  const sortEvs = arr => [...arr].sort((a,b) => new Date(a.date+'T'+(a.time||'00:00')) - new Date(b.date+'T'+(b.time||'00:00')));

  const addScheduleEvent = (formData) => {
    const ev = { id: Date.now().toString(36)+Math.random().toString(36).slice(2), createdAt: new Date().toISOString(), ...formData };
    const updated = sortEvs([...listSchedule, ev]);
    setListSchedule(updated);
    localStorage.setItem('listSchedule', JSON.stringify(updated));
    fetch('/api/schedule-data', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'add', event:ev, by:getWho() }) }).catch(()=>{});
    return ev;
  };

  const updateScheduleEvent = (id, fields) => {
    const updated = sortEvs(listSchedule.map(e => e.id === id ? { ...e, ...fields } : e));
    setListSchedule(updated);
    localStorage.setItem('listSchedule', JSON.stringify(updated));
    fetch('/api/schedule-data', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'update', id, fields, by:getWho() }) }).catch(()=>{});
  };

  // « Parti » depuis la notification de départ: ferme le pointage en cours puis ouvre les notes (comme le bouton Parti)
  const leaveAt = (ev) => {
    const log = ev.timeLog || [];
    if (!log.length || log[log.length - 1].e) return;
    updateScheduleEvent(ev.id, { timeLog: log.map((x, i) => (i === log.length - 1 ? { ...x, e: new Date().toISOString() } : x)) });
    leaveSite(ev);
  };
  const arriveAt = (ev) => updateScheduleEvent(ev.id, { timeLog: [...(ev.timeLog || []), { s: new Date().toISOString(), e: null, w: getWho() }] });
  const openEventDay = (ev) => { setTab('schedule'); setCalYear(parseInt(ev.date.slice(0,4))); setCalMonth(parseInt(ev.date.slice(5,7))-1); setSelectedDay(ev.date); setCalView('grille'); };
  const shiftMonth = (delta) => { let m = calMonth + delta, y = calYear; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } setCalMonth(m); setCalYear(y); setSelectedDay(null); };
  const shiftDay = (delta) => { if (!selectedDay) return; const d = new Date(selectedDay + 'T12:00:00'); d.setDate(d.getDate() + delta); setSelectedDay(d.toLocaleDateString('en-CA')); setCalYear(d.getFullYear()); setCalMonth(d.getMonth()); };
  // En quittant un chantier (« Parti »): aller aux Notes pour faire la liste de matériel, sauf si elle est déjà faite pour ce client
  const leaveSite = (ev) => {
    const same = (a, b) => !!a.trim() && a.trim().toLowerCase() === (b || '').trim().toLowerCase();
    if (invoiceItems.length > 0 && same(clientName, ev.clientName)) return;
    if (invoiceItems.length === 0) { setClientName(ev.clientName || ''); setJobAddress(ev.address || ''); setJobDesc(ev.notes || ev.title || ''); }
    setLeaveBanner({ title: ev.clientName || ev.title || 'ce chantier', otherList: invoiceItems.length > 0 });
    setTab('parse');
  };
  const leaveBannerEl = leaveBanner && (
    <div style={{ background: 'rgba(22,163,74,0.12)', border: '1px solid #16a34a', borderRadius: 10, padding: '10px 12px', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
      <div style={{ fontSize: 13, color: C.text }}>
        👋 Tu viens de quitter <b>{leaveBanner.title}</b>. Fais la liste de matériel maintenant, pendant que c'est frais.
        {leaveBanner.otherList && <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>Attention: la liste en cours ({invoiceItems.length} article(s)) est pour un autre client — rien n'a été changé.</div>}
      </div>
      <button onClick={() => setLeaveBanner(null)} style={{ background: 'none', border: 'none', color: C.textMuted, fontSize: 18, cursor: 'pointer', lineHeight: 1 }}>×</button>
    </div>
  );

  const deleteScheduleEvent = (id) => {
    const updated = listSchedule.filter(e => e.id !== id);
    setListSchedule(updated);
    localStorage.setItem('listSchedule', JSON.stringify(updated));
    fetch('/api/schedule-data', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'delete', id, by:getWho() }) }).catch(()=>{});
  };

  const openNewEvent = (dayStr) => {
    setEditingEvId(null);
    setEvForm({ ...EMPTY_EV_FORM, date: dayStr || '' });
    setShowEvForm(true);
  };

  const openEditEvent = (ev) => {
    setEditingEvId(ev.id);
    setEvForm({ title:ev.title||'', clientName:ev.clientName||'', clientPhone:ev.clientPhone||'', clientEmail:ev.clientEmail||'', address:ev.address||'', lat:ev.lat||null, lon:ev.lon||null, date:ev.date||'', endDate:ev.endDate||'', allDay:!!ev.allDay || !ev.time, autoReminder:!!ev.autoReminder, autoReminderSentAt:ev.autoReminderSentAt||'', myRem:Array.isArray(ev.myRem)?ev.myRem:['eve'], memoDate:ev.memoDate||'', memoTime:ev.memoTime||'', memoText:ev.memoText||'', time:ev.time||'09:00', duration:ev.duration||'2', notes:ev.notes||'', status:ev.status||'scheduled', type:ev.type||'', needsSignature:ev.needsSignature||false });
    setShowEvForm(true);
  };

  const saveEventForm = () => {
    if (!evForm.title.trim() || !evForm.date || (!evForm.allDay && !evForm.time)) return;
    const { autoReminderSentAt: _sentAt, ...formFields } = evForm; // l'état « rappel envoyé » est géré par le serveur
    const data = { ...formFields, endDate: evForm.endDate && evForm.endDate > evForm.date ? evForm.endDate : '', time: evForm.allDay ? '' : evForm.time, allDay: !!evForm.allDay, autoReminder: !!evForm.autoReminder };
    if (editingEvId) { updateScheduleEvent(editingEvId, data); }
    else { addScheduleEvent(data); }
    setShowEvForm(false);
    setEvForm(EMPTY_EV_FORM);
    setEditingEvId(null);
  };

  // Pad de signature — dessin sur canvas
  const startSig = (ev, canvasEl) => {
    if (!canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const ctx = canvasEl.getContext('2d');
    ctx.strokeStyle = '#0c2240'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    const getXY = e => {
      const src = e.touches ? e.touches[0] : e;
      return [src.clientX - rect.left, src.clientY - rect.top];
    };
    const [sx, sy] = getXY(ev);
    ctx.beginPath(); ctx.moveTo(sx, sy);
    const draw = e => { e.preventDefault(); const [x,y]=getXY(e); ctx.lineTo(x,y); ctx.stroke(); };
    const stop = () => { canvasEl.removeEventListener('mousemove',draw); canvasEl.removeEventListener('mouseup',stop); canvasEl.removeEventListener('touchmove',draw); canvasEl.removeEventListener('touchend',stop); };
    canvasEl.addEventListener('mousemove',draw); canvasEl.addEventListener('mouseup',stop);
    canvasEl.addEventListener('touchmove',draw,{passive:false}); canvasEl.addEventListener('touchend',stop);
  };

  const saveSig = (canvasEl, eventId) => {
    if (!canvasEl) return;
    const dataUrl = canvasEl.toDataURL('image/png');
    const signedAt = new Date().toISOString();
    updateScheduleEvent(eventId, { signature: dataUrl, signedAt, status:'completed' });
    setSigState(EMPTY_SIG_STATE);
  };

  const sendEventReminder = async (ev, type = 'reminder') => {
    if (!ev.clientEmail) {
      alert('Aucun courriel client enregistré pour ce rendez-vous.');
      return;
    }
    setReminderSending(p => ({ ...p, [ev.id + '_' + type]: 'sending' }));
    try {
      const res = await fetch('/api/send-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: ev, type, lang: 'fr' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setReminderSending(p => ({ ...p, [ev.id + '_' + type]: 'ok' }));
        setTimeout(() => setReminderSending(p => { const n={...p}; delete n[ev.id + '_' + type]; return n; }), 3000);
      } else {
        setReminderSending(p => ({ ...p, [ev.id + '_' + type]: 'err' }));
        setTimeout(() => setReminderSending(p => { const n={...p}; delete n[ev.id + '_' + type]; return n; }), 4000);
        alert('Erreur envoi: ' + (data.error || 'Inconnue'));
      }
    } catch(e) {
      setReminderSending(p => ({ ...p, [ev.id + '_' + type]: 'err' }));
      setTimeout(() => setReminderSending(p => { const n={...p}; delete n[ev.id + '_' + type]; return n; }), 4000);
    }
  };


  // ── LOGIN SCREEN ── (compte par personne + code à 6 chiffres aux 7 jours: src/Login.js, api/_auth.js)
  if (authed === null) return <div style={{ minHeight: '100vh', background: '#0f1628' }} />;
  if (!authed) return <Login />;

  // ── MOBILE LAYOUT ─────────────────────────────────────────────────────────
  if (isMobile && mobileView === 'mobile') {
    const mTabs = [
      { id: 'parse',    icon: '📋', label: 'Notes' },
      { id: 'invoice',  icon: '📦', label: 'Liste' },
      { id: 'schedule', icon: '📅', label: 'Horaire' },
      { id: 'catalog',  icon: '🗂️', label: 'Catalogue' },
      { id: 'history',  icon: '🕐', label: 'Historique' },
      { id: 'achats',   icon: '🧾', label: 'Achats' },
      { id: 'stock',    icon: '🗃️', label: 'Stock' },
      { id: 'finances', icon: '💰', label: 'Finances' },
      { id: 'margins',  icon: '📊', label: 'Marges' },
      { id: 'rapport',  icon: '📋', label: 'Rapport' },
    ];
  const _signToken = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('sign') : null;
  if (_signToken) return React.createElement(SigningPage, { token: _signToken });
    return (
      <div className={'app-root theme-' + themeName} style={{ '--app-bg': C.bg, minHeight: '100dvh', background: C.bg, fontFamily: 'system-ui,-apple-system,sans-serif', color: C.text, paddingBottom: 'calc(84px + env(safe-area-inset-bottom))' }}>
        {/* Mobile Header */}
        <div className="app-hdr" style={{ background: C.headerBg || C.header, padding: 'calc(8px + env(safe-area-inset-top)) 14px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 50, boxShadow: '0 1px 0 rgba(255,255,255,0.08), 0 4px 14px rgba(0,0,0,0.14)' }}>
          <img src={process.env.PUBLIC_URL + '/logo-wide.svg'} alt="Révolution Plomberie" style={{ height: 34, filter: 'brightness(0) invert(1)', display: 'block' }} />
          <div className="no-print" style={{ display: 'flex', gap: 6 }}>
            {[[() => setShowThemes(p => !p), '🎨', 'Thème'], [() => setMobileView('desktop'), '🖥️', 'Version bureau'], [() => setShowAccounts(true), '🔒', 'Comptes / se déconnecter']].map(([fn, ic, lb]) => (
              <button key={lb} aria-label={lb} onClick={fn} style={{ width: 36, height: 36, padding: 0, background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 10, color: 'white', cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>{ic}</button>
            ))}
          </div>
          {showThemes && (
            <div className="no-print" style={{ position: 'absolute', right: 12, top: 'calc(52px + env(safe-area-inset-top))', background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 8, zIndex: 100, minWidth: 140, boxShadow: '0 4px 16px rgba(0,0,0,0.2)' }}>
              {Object.entries(THEMES).map(([key, t]) => (
                <button key={key} onClick={() => { setThemeName(key); setShowThemes(false); }} style={{ display: 'block', width: '100%', padding: '10px 12px', background: themeName === key ? C.accent : 'transparent', border: 'none', borderRadius: 6, color: themeName === key ? 'white' : C.text, cursor: 'pointer', fontSize: 14, fontFamily: 'inherit', textAlign: 'left', fontWeight: themeName === key ? 700 : 400 }}>{t.name}</button>
              ))}
            </div>
          )}
        </div>

        {/* Mobile Content */}
        <div style={{ padding: '16px 14px' }}>

          {/* PARSE TAB - mobile */}
          {tab === 'parse' && (
            <div>
              {leaveBannerEl}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, color: C.accent, textTransform: 'uppercase' }}>Coller la liste de matériaux</div>
                {notesText.trim() && (
                  <button onClick={() => setNotesText('')} style={{ padding: '5px 12px', background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}>🗑️ Effacer</button>
                )}
              </div>
              <textarea
                value={notesText}
                onChange={e => setNotesText(e.target.value)}
                placeholder="Collez votre liste ici..."
                style={{ width: '100%', height: 220, background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, color: C.text, fontFamily: 'inherit', fontSize: 16, resize: 'none', outline: 'none', boxSizing: 'border-box' }}
              />
              <button onClick={handleParse} disabled={parsing} style={{ marginTop: 12, width: '100%', padding: 18, background: parsing ? C.textLight : C.accent, border: 'none', borderRadius: 12, color: 'white', fontSize: 17, fontFamily: 'inherit', cursor: parsing ? 'not-allowed' : 'pointer', fontWeight: 700, WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}>
                {parsing ? '⏳ Analyse en cours...' : '⚡ Analyser avec l\'IA'}
              </button>
              {parseError && <div style={{ marginTop: 10, color: '#c0392b', fontSize: 13, background: '#fdecea', padding: '10px 14px', borderRadius: 8 }}>{parseError}</div>}

              {/* Review panel mobile */}
              {pendingReview.length > 0 && (
                <div style={{ marginTop: 20 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#e67e22', marginBottom: 12 }}>
                    ⚠️ {pendingReview.length} item{pendingReview.length > 1 ? 's' : ''} à confirmer
                  </div>
                  {reviewNag && <div style={{ fontSize: 13, color: C.text, background: '#e67e2218', borderRadius: 8, padding: '8px 10px', marginBottom: 10 }}>📋 La liste s'ouvrira dès que tous les items seront confirmés (ou ignorés).</div>}
                  {pendingReview.map(r => (
                    <div key={r.id} style={{ background: C.card, border: '2px solid #e67e22', borderRadius: 12, padding: 14, marginBottom: 12 }}>
                      <div style={{ fontSize: 13, fontStyle: 'italic', color: C.text, marginBottom: 4 }}>"{r.note}"</div>
                      <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 12 }}>Qté: <strong>{r.qty}</strong>{r.matches.length > 0 && <> · Confiance: <strong style={{ color: '#e67e22' }}>{Math.round(r.confidence * 100)}%</strong></>}</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {r.matches.slice(0, 3).map((m, idx) => (
                          <button key={m.code} onClick={() => confirmReviewItem(r.id, m.code)} style={{ padding: '12px 14px', background: idx === 0 ? C.accent + '18' : C.inputBg, border: `2px solid ${idx === 0 ? C.accent : C.border}`, borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}>
                            {idx === 0 && <div style={{ fontSize: 9, fontWeight: 700, color: C.accent, marginBottom: 3, letterSpacing: 1 }}>MEILLEUR CHOIX</div>}
                            <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{m.product.name}</div>
                            <div style={{ fontSize: 12, color: C.textMuted }}>#{m.code} · {m.product.dim} · <strong style={{ color: C.accent }}>{fmt(m.product.sell)}</strong></div>
                          </button>
                        ))}
                        {r.matches.length === 0 && <div style={{ fontSize: 12, color: '#c0392b' }}>Rien de trouvé dans ton catalogue.</div>}
                        {renderSuggest(r)}
                        <button onClick={() => skipReviewItem(r.id)} style={{ padding: '10px', background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13 }}>Ignorer</button>
                      </div>
                    </div>
                  ))}
                  <div style={{ padding: 12, borderRadius: 10, background: '#e67e2218', border: '1px solid #e67e22', color: C.text, fontSize: 13, textAlign: 'center' }}>
                    Confirme ou ignore {pendingReview.length > 1 ? `les ${pendingReview.length} items` : "l'item"} ci-dessus: la liste s'ouvrira toute seule ensuite.
                  </div>
                </div>
              )}
            </div>
          )}

          {/* INVOICE TAB - mobile */}
          {tab === 'invoice' && (
            <div>
              {/* Client info compact */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
                {[['Client', clientName, setClientName], ['Adresse des travaux', jobAddress, setJobAddress], ['Description', jobDesc, setJobDesc], ['Facture #', invoiceNum, setInvoiceNum]].map(([label, val, setter]) => (
                  <div key={label}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 1 }}>{label}</div>
                    <input value={val} onChange={e => setter(e.target.value)} style={{ width: '100%', background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: '11px 14px', color: C.text, fontFamily: 'inherit', fontSize: 16, outline: 'none', boxSizing: 'border-box' }} />
                  </div>
                ))}
              </div>

              {/* Items as cards */}
              {invoiceItems.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: C.textLight, fontSize: 14 }}>
                  Aucun article — analysez vos notes ou ajoutez depuis le catalogue
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                  {invoiceItems.map((item, idx) => (
                    <div key={item.id} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div onClick={sheetClick(item.product.code)} style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}>{item.product.name}</div>
                        <div style={{ fontSize: 11, color: C.textMuted }}>{item.product.dim} · <span style={{ color: CAT_COLORS[item.product.category], fontWeight: 600 }}>{item.product.category}</span></div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: C.accent }}>{fmt(item.qty * item.product.sell)}</div>
                          <div style={{ fontSize: 11, color: C.textMuted }}>{fmt(item.product.sell)} × </div>
                        </div>
                        <input
                          type="number" value={item.qty} onChange={e => updateQty(item.id, e.target.value)} onBlur={e => commitQty(item.id, e.target.value)}
                          step="0.25" min="0" inputMode="decimal"
                          style={{ width: 58, background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 4px', color: C.text, fontFamily: 'inherit', fontSize: 16, textAlign: 'center', outline: 'none' }}
                        />
                        <button onClick={() => removeItem(item.id)} style={{ background: 'none', border: 'none', color: '#e74c3c', cursor: 'pointer', fontSize: 20, padding: '4px', lineHeight: 1 }}>✕</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Totals */}
              <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: `1px solid ${C.rowBorder}`, fontSize: 14, color: C.textMuted }}>
                  <span>Sous-total</span><span>{fmt(subtotalBase)}</span>
                </div>
                {margeBonus !== 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: `1px solid ${C.rowBorder}`, fontSize: 14, color: margeBonus > 0 ? '#16a34a' : '#dc2626', fontWeight: 600 }}>
                    <span>{bonusLabel(margeBonus)}</span><span>{margeBonus > 0 ? '+' : '−'}{fmt(Math.abs(bonusAmount))}</span>
                  </div>
                )}
                {[['TPS (5%)', tps], ['TVQ (9.975%)', tvq]].map(([label, val]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: `1px solid ${C.rowBorder}`, fontSize: 14, color: C.textMuted }}>
                    <span>{label}</span><span>{fmt(val)}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 12, fontSize: 22, fontWeight: 700 }}>
                  <span>TOTAL</span><span style={{ color: C.accent }}>{fmt(total)}</span>
                </div>
                {profitRow(true)}
              </div>

              {/* Marge bonus buttons - visible app seulement */}
              <div className="no-print" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 10, textTransform: 'uppercase', letterSpacing: 1 }}>📈 Bonification de marge (interne)</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {[0, 5, 10, 15, 20].map(pct => bonusBtn(pct, false))}
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, margin: '12px 0 8px', textTransform: 'uppercase', letterSpacing: 1 }}>📉 Rabais de volume (affiché au client)</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {[0, -5, -10, -15, -20].map(pct => bonusBtn(pct, false, 'Aucun'))}
                </div>
              </div>

              {/* Action buttons */}
              <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button onClick={() => setTab('catalog')} style={{ padding: 15, background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 10, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 600 }}>
                  + Ajouter depuis catalogue
                </button>
                <button onClick={saveToWeeklyReport} disabled={invoiceItems.length === 0} style={{ padding: 15, background: invoiceItems.length === 0 ? C.inputBg : '#16a34a', border: 'none', borderRadius: 10, color: invoiceItems.length === 0 ? C.textLight : 'white', cursor: invoiceItems.length === 0 ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 700 }}>
                  📊 Ajouter au rapport semaine
                </button>
                {priceBanner()}
                <LinkToEvent C={C} events={listSchedule} value={invoiceEventId} onPick={linkInvoiceToEvent} />
                <button onClick={handleSaveInvoice} disabled={invoiceItems.length === 0} style={{ padding: 15, background: invoiceItems.length === 0 ? C.inputBg : (invoiceSaved ? '#16a34a' : '#0f4c8a'), border: 'none', borderRadius: 10, color: invoiceItems.length === 0 ? C.textLight : 'white', cursor: invoiceItems.length === 0 ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, transition: 'background 0.3s' }}>
                  {invoiceSaved ? (invoiceEditId ? '✅ Liste mise à jour !' : '✅ Sauvegardé !') : (invoiceEditId ? '💾 Mettre à jour la liste' : '💾 Sauvegarder la facture')}
                </button>
                {invoiceEditId && <button onClick={saveAsNewCopy} style={{ padding: 10, background: 'transparent', border: `1px dashed ${C.border}`, borderRadius: 8, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12 }}>📄 Enregistrer comme nouvelle copie (ne pas modifier l'originale)</button>}
                {pdfBtn({ padding: 15, borderRadius: 10, fontSize: 15 })}
                {quoteBtn(false)}
                <button onClick={printInvoice} style={{ padding: 15, background: C.accent, border: 'none', borderRadius: 10, color: 'white', cursor: 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 700 }}>
                  🖨️ Imprimer / PDF
                </button>
                <button onClick={() => setShowShopping(true)} disabled={invoiceItems.length === 0} style={{ padding: 15, background: invoiceItems.length === 0 ? C.inputBg : '#0f766e', border: 'none', borderRadius: 10, color: 'white', cursor: invoiceItems.length === 0 ? 'default' : 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 700 }}>
                  🛒 Liste d'achats
                </button>
                {invoiceItems.length > 0 && (
                  <button onClick={() => { if (window.confirm('Effacer la liste actuelle et commencer une nouvelle facture?')) { setInvoiceItems([]); setClientName(''); setJobAddress(''); setJobDesc(''); setInvoiceNum('001'); setMargeBonus(0); setInvoiceSaved(false); setInvoiceEventId(''); setInvoiceEntryId(null); setInvoiceEditId(null); setPriceFrozen(false); setPriceNote(null); versionBaseRef.current = null; setTab('parse'); } }} style={{ padding: 12, background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 10, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, touchAction: 'manipulation' }}>
                    🗑️ Nouvelle facture
                  </button>
                )}
                {saveStatus && <div style={{ textAlign: 'center', fontSize: 14, fontWeight: 600, color: saveStatus.startsWith('✅') ? '#16a34a' : '#c0392b' }}>{saveStatus}</div>}
              </div>
            </div>
          )}

          {/* CATALOG TAB - mobile */}
          {tab === 'catalog' && gapOnly && <GapPage C={C} products={allProducts} index={supplierIndex} onUpdateCost={updateProductCost} onCreateProduct={createProductFromSupplier} categories={Object.keys(CAT_COLORS)} onBack={() => setGapOnly(false)} />}
          {tab === 'catalog' && !gapOnly && (
            <div>
              <GapBanner C={C} lowCount={gapLowCount} highCount={gapHighCount} gapOnly={gapOnly} onToggle={() => setGapOnly(g => !g)} />
              {catToggle()}
              {catSection === 'fournisseurs' ? (<><SharedSearch C={C} value={searchTerm} onChange={setSearchTerm} />{fournCat()}</>) : (<>
              <input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Rechercher..." style={{ width: '100%', background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: '12px 14px', color: C.text, fontFamily: 'inherit', fontSize: 16, outline: 'none', boxSizing: 'border-box', marginBottom: 10 }} />
              <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, marginBottom: 12, WebkitOverflowScrolling: 'touch' }}>
                {['ALL', 'ROUGH ABS', 'ROUGH PEX', 'FOND DE TERRE', 'FINITION'].map(cat => (
                  <button key={cat} onClick={() => setSelectedCat(cat)} style={{ padding: '8px 14px', background: selectedCat === cat ? (CAT_COLORS[cat] || C.accent) : C.card, border: `1px solid ${selectedCat === cat ? (CAT_COLORS[cat] || C.accent) : C.border}`, borderRadius: 20, color: selectedCat === cat ? 'white' : C.textMuted, cursor: 'pointer', fontSize: 12, fontFamily: 'inherit', fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}>{cat}</button>
                ))}
              </div>

              {/* Sync status catalogue - mobile */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                {catalogSync === 'sync' && <div style={{ fontSize: 11, color: C.textMuted }}>⟳ Sync catalogue…</div>}
                {catalogSync === 'ok' && <div style={{ fontSize: 11, color: '#16a34a' }}>✓ Catalogue synchronisé</div>}
                {catalogSync === 'offline' && <div style={{ fontSize: 11, color: '#c0392b' }}>📵 Hors-ligne</div>}
                <button onClick={() => syncCatalog()} disabled={catalogSync === 'sync'} style={{ padding: '5px 10px', background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 11, touchAction: 'manipulation', opacity: catalogSync === 'sync' ? 0.5 : 1 }}>🔄</button>
              </div>

              {/* Bouton + Nouveau produit - mobile */}
              <button onClick={() => { setShowAddForm(p => !p); setAddError(''); }} style={{ width: '100%', padding: '12px', background: showAddForm ? C.accent : C.card, border: `1px solid ${showAddForm ? C.accent : C.border}`, borderRadius: 10, color: showAddForm ? 'white' : C.accent, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, marginBottom: 12, WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}>
                {showAddForm ? '✕ Fermer' : '➕ Nouveau produit'}
              </button>
              <button onClick={() => setShowNewCatForm(true)} style={{ width: '100%', padding: '10px', marginTop: 6, background: 'transparent', border: `1px solid ${C.accent}`, borderRadius: 8, color: C.accent, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, touchAction: 'manipulation' }}>🏷️ Nouvelle catégorie</button>

              {/* Formulaire ajout produit - mobile */}
              {showAddForm && (
                <div style={{ background: C.card, border: `2px solid ${C.accent}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.accent, marginBottom: 14 }}>Ajouter un nouveau produit</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
                    {[['Code', 'code', 'ex: 5001'], ['Nom', 'name', 'ex: Coude 90 spécial'], ['Dimension', 'dim', 'ex: 2']].map(([label, field, placeholder]) => (
                      <div key={field}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
                        <input value={newProduct[field]} onChange={e => setNewProduct(p => ({ ...p, [field]: e.target.value }))} placeholder={placeholder} style={{ width: '100%', background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 12px', color: C.text, fontFamily: 'inherit', fontSize: 16, outline: 'none', boxSizing: 'border-box' }} />
                      </div>
                    ))}
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 }}>Catégorie</div>
                      <select value={newProduct.category} onChange={e => setNewProduct(p => ({ ...p, category: e.target.value }))} style={{ width: '100%', background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 12px', color: C.text, fontFamily: 'inherit', fontSize: 16, outline: 'none', boxSizing: 'border-box' }}>
                        {['ROUGH ABS', 'ROUGH PEX', 'FOND DE TERRE', 'FINITION'].map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 }}>Coût ($)</div>
                      <input type="number" value={newProduct.cost} onChange={e => setNewProduct(p => ({ ...p, cost: e.target.value }))} placeholder="ex: 12.50" inputMode="decimal" style={{ width: '100%', background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 12px', color: C.text, fontFamily: 'inherit', fontSize: 16, outline: 'none', boxSizing: 'border-box' }} />
                    </div>
                  </div>
                  {newProduct.cost && parseFloat(newProduct.cost) > 0 && (
                    <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 10 }}>
                      Prix de vente: <strong style={{ color: C.accent }}>{fmt(getSellPrice(parseFloat(newProduct.cost), newProduct.category, null, ringOf(newProduct)))}</strong> (marge {Math.round((categoryMargins[newProduct.category] ?? DEFAULT_MARGINS[newProduct.category]) * 100)}%)
                    </div>
                  )}
                  {addError && <div style={{ color: '#c0392b', fontSize: 13, background: '#fdecea', padding: '8px 12px', borderRadius: 6, marginBottom: 10 }}>{addError}</div>}
                  <button onClick={saveCustomProduct} style={{ width: '100%', padding: 14, background: C.accent, border: 'none', borderRadius: 10, color: 'white', cursor: 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}>✓ Sauvegarder</button>
                </div>
              )}

              <div style={{ fontSize: 11, color: C.textLight, marginBottom: 10 }}>{filtered.length} produits</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              {selectedItems.size > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: '#0f2a4a', borderRadius: 8, marginBottom: 8, border: '1px solid #3b82f6', flexWrap: 'wrap' }}>
                  <span style={{ color: '#93c5fd', fontSize: 12, fontWeight: 700, flex: 1, minWidth: 80 }}>{selectedItems.size} sélectionné{selectedItems.size > 1 ? 's' : ''}</span>
                  <select value={bulkCat} onChange={e => setBulkCat(e.target.value)} style={{ flex: 2, minWidth: 100, padding: '6px 8px', background: '#0f172a', border: '1px solid #334155', borderRadius: 6, color: '#f1f5f9', fontSize: 12 }}>
                    <option value="">Catégorie...</option>
                    {[...Object.keys(CAT_COLORS), ...customCategories.map(cc => cc.name)].map(cat => <option key={cat} value={cat}>{cat}</option>)}
                  </select>
                  <button onClick={() => { if (!bulkCat) return; const upd = { ...categoryOverrides }; selectedItems.forEach(code => { upd[code] = bulkCat; }); setCategoryOverrides(upd); localStorage.setItem('catOverrides', JSON.stringify(upd)); setSelectedItems(new Set()); setBulkCat(''); }} style={{ padding: '6px 14px', background: '#3b82f6', border: 'none', borderRadius: 6, color: 'white', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>OK</button>
                  <button onClick={() => { setSelectedItems(new Set()); setBulkCat(''); }} style={{ padding: '6px 10px', background: 'transparent', border: '1px solid #475569', borderRadius: 6, color: '#94a3b8', fontSize: 11, cursor: 'pointer' }}>✕</button>
                </div>
              )}
{filtered.map(p => {
                  const isCustom = !!customProducts[String(p.code)];
                  const isEditing = editingCode === String(p.code);

                  if (isEditing) return (
                    <div key={p.code} style={{ background: C.card, border: `2px solid ${C.accent}`, borderRadius: 12, padding: 16 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: C.accent, marginBottom: 12 }}>✏️ MODIFIER #{p.code}</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
                        {[['Nom', 'name', 'text'], ['Dimension', 'dim', 'text'], ['Coût ($)', 'cost', 'number']].map(([label, field, type]) => (
                          <div key={field}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4, textTransform: 'uppercase' }}>{label}</div>
                            <input type={type} value={editForm[field]} onChange={e => setEditForm(f => ({ ...f, [field]: e.target.value }))}
                              style={{ width: '100%', background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 12px', color: C.text, fontFamily: 'inherit', fontSize: 16, outline: 'none', boxSizing: 'border-box' }} />
                          </div>
                        ))}
                        <div>
                          <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4, textTransform: 'uppercase' }}>Catégorie</div>
                          <select value={editForm.category} onChange={e => setEditForm(f => ({ ...f, category: e.target.value }))}
                            style={{ width: '100%', background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 12px', color: C.text, fontFamily: 'inherit', fontSize: 16, outline: 'none' }}>
                            {['ROUGH ABS', 'ROUGH PEX', 'FOND DE TERRE', 'FINITION'].map(c => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                        <div>
                          <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4, textTransform: 'uppercase' }}>
                            Marge individuelle (%) — laisser vide pour catégorie ({Math.round((categoryMargins[editForm.category] ?? DEFAULT_MARGINS[editForm.category]) * 100)}%)
                          </div>
                          <input type="number" min="1" max="60"
                            placeholder={`${Math.round((categoryMargins[editForm.category] ?? DEFAULT_MARGINS[editForm.category]) * 100)} (catégorie)`}
                            value={editForm.overrideMargin ?? ''}
                            onChange={e => setEditForm(f => ({ ...f, overrideMargin: e.target.value === '' ? null : e.target.value }))}
                            style={{ width: '100%', background: C.inputBg, border: `1px solid ${C.accent}`, borderRadius: 8, padding: '10px 12px', color: C.text, fontFamily: 'inherit', fontSize: 16, outline: 'none', boxSizing: 'border-box' }} />
                        </div>
                      </div>
                      {editForm.cost && parseFloat(editForm.cost) > 0 && (() => {
                        const overrideMargin = editForm.overrideMargin ? parseFloat(editForm.overrideMargin) / 100 : null;
                        const effectiveMargin = overrideMargin ?? (categoryMargins[editForm.category] ?? DEFAULT_MARGINS[editForm.category]);
                        return (
                          <div style={{ fontSize: 12, color: C.textMuted, background: C.inputBg, padding: '8px 12px', borderRadius: 8, marginBottom: 12 }}>
                            Prix vente: <strong style={{ color: C.accent }}>{fmt(getSellPrice(parseFloat(editForm.cost), editForm.category, overrideMargin, ringOf({ ...(PRODUCTS[editingCode] || {}), ...(customProducts[editingCode] || {}), ...editForm })))}</strong>
                            <span style={{ marginLeft: 8 }}>marge: <strong style={{ color: overrideMargin ? '#e67e22' : C.textMuted }}>{Math.round(effectiveMargin * 100)}%{overrideMargin ? ' (individuelle)' : ' (catégorie)'}</strong></span>
                          </div>
                        );
                      })()}
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={() => saveEdit(String(p.code))} style={{ flex: 1, padding: 12, background: C.accent, border: 'none', borderRadius: 8, color: 'white', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, touchAction: 'manipulation' }}>✓ Sauver</button>
                        <button onClick={() => setEditingCode(null)} style={{ flex: 1, padding: 12, background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, touchAction: 'manipulation' }}>Annuler</button>
                      </div>
                    </div>
                  );

                  return (
                    <div key={p.code} style={{ background: selectedItems.has(String(p.code)) ? '#0f2a4a' : C.card, border: `1px solid ${selectedItems.has(String(p.code)) ? '#3b82f6' : (isCustom ? C.accent : C.border)}`, borderRadius: 10, padding: '12px 14px', position: 'relative' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div onClick={e => { e.stopPropagation(); setSelectedItems(prev => { const n = new Set(prev); n.has(String(p.code)) ? n.delete(String(p.code)) : n.add(String(p.code)); return n; }); }} style={{ width: 26, height: 26, borderRadius: 6, border: `3px solid ${selectedItems.has(String(p.code)) ? '#3b82f6' : '#94a3b8'}`, background: selectedItems.has(String(p.code)) ? '#3b82f6' : 'rgba(255,255,255,0.12)', boxShadow: selectedItems.has(String(p.code)) ? '0 0 8px rgba(59,130,246,0.5)' : 'inset 0 0 0 1px rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>{selectedItems.has(String(p.code)) ? '✓' : ''}</div>
                        <div onClick={() => openProductSheet(p.code)} role="button" aria-label="Voir la fiche" style={{ cursor: 'pointer', flexShrink: 0 }}><ProdIcon name={p.name} category={p.category} dim={p.dim} size={44} /></div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div onClick={() => openProductSheet(p.code)} style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 2, cursor: 'pointer' }}>
                            {p.name}
                            {isCustom && <span style={{ fontSize: 9, background: C.accent, color: 'white', borderRadius: 3, padding: '1px 5px', marginLeft: 6, fontWeight: 700 }}>CUSTOM</span>}
                          </div>
                          <div onClick={() => openProductSheet(p.code)} style={{ fontSize: 11, color: C.textMuted, cursor: 'pointer' }}>#{p.code} · {p.dim}</div>
                          <div style={{ marginTop: 4, position: 'relative' }}>
                            <span onClick={() => setEditingCategoryFor(editingCategoryFor === p.code ? null : p.code)} style={{ cursor: 'pointer', color: 'white', fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.3)', background: CAT_COLORS[categoryOverrides[p.code] || p.category] || '#7c3aed', whiteSpace: 'nowrap' }}>
                              {categoryOverrides[p.code] || p.category}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: C.textLight }}>coût: {fmt(p.cost)}</div>
                          <SupplierRefs C={C} product={p} index={supplierIndex} onUpdateCost={updateProductCost} />
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
                          <div style={{ fontSize: 16, fontWeight: 700, color: C.accent }}>{fmt(p.sell)}</div>
                          <div style={{display:'flex',alignItems:'center',gap:6}}>
                          <input type="number" min="1" inputMode="numeric" value={catQtyMap[p.code] ?? 1} onFocus={e=>e.target.select()} onChange={e=>{const v=e.target.value;setCatQtyMap(prev=>({...prev,[p.code]:v}));}} onBlur={e=>{if(!(parseInt(e.target.value)>0))setCatQtyMap(prev=>{const n={...prev};delete n[p.code];return n;});}} style={{width:46,padding:'6px 4px',borderRadius:6,border:`1px solid ${C.border}`,background:C.inputBg,color:C.text,fontSize:13,textAlign:'center',fontFamily:'inherit',touchAction:'manipulation'}}/>
                          <button onClick={()=>{addProduct(p.code,Math.max(1,parseInt(catQtyMap[p.code])||1));setCatQtyMap(prev=>{const n={...prev};delete n[p.code];return n;});setTab('invoice');}} style={{padding:'8px 14px',background:C.accent,border:'none',borderRadius:8,color:'white',cursor:'pointer',fontFamily:'inherit',fontSize:13,fontWeight:700,touchAction:'manipulation'}}>+ Ajouter</button>
                        </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
                        <button onClick={() => startEdit(p)} style={{ flex: 1, padding: '8px', background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, touchAction: 'manipulation' }}>✏️ Modifier</button>
                        {isCustom && (
                          <button onClick={() => deleteCustomProduct(String(p.code))} style={{ padding: '8px 16px', background: '#fdecea', border: '1px solid #f5c6c6', borderRadius: 8, color: '#c0392b', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, touchAction: 'manipulation' }}>✕ Supprimer</button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {supGroup()}
              </>)}
            </div>
          )}

          {/* SCHEDULE TAB - mobile */}
          {tab === 'schedule' && (() => {
            const totalDays = daysInMonth(calYear, calMonth);
            const offset    = firstWeekday(calYear, calMonth);
            const today     = new Date().toLocaleDateString('en-CA');
            const evsByDay  = {};
            listSchedule.forEach(e => { eventDays(e).forEach(d => { (evsByDay[d] = evsByDay[d] || []).push(e); }); });
            const { slotOf } = multiDaySlots(listSchedule);
            const dayEvs    = selectedDay ? [...(evsByDay[selectedDay]||[])].sort((a,b) => (a.time?1:0)-(b.time?1:0) || String(a.time||'').localeCompare(String(b.time||''))) : []; // journée entière d'abord, puis par heure
            const upcoming  = listSchedule.filter(e => (e.endDate || e.date) >= today && e.status !== 'cancelled').slice(0,5);
            return (
              <div>
                {/* En-tête mois */}
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 }}>
                  <button onClick={() => { let m=calMonth-1,y=calYear; if(m<0){m=11;y--;} setCalMonth(m);setCalYear(y);setSelectedDay(null); }} style={{ padding:'6px 12px', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:18, cursor:'pointer' }}>‹</button>
                  <div style={{ fontSize:15, fontWeight:700, color:C.text }}>{CAL_MONTHS[calMonth]} {calYear}</div>
                  <button onClick={() => { let m=calMonth+1,y=calYear; if(m>11){m=0;y++;} setCalMonth(m);setCalYear(y);setSelectedDay(null); }} style={{ padding:'6px 12px', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:18, cursor:'pointer' }}>›</button>
                </div>
{/* Vue */}
                <TodayCard C={C} events={listSchedule} today={today} onOpen={openEventDay} onGoStock={() => setTab('stock')} />
                <MailCard C={C} />
                <OrderList C={C} />
                <ToInvoice C={C} events={listSchedule} today={today} history={liveHistory} products={{ ...PRODUCTS, ...customProducts }} onUpdate={updateScheduleEvent} onOpen={openEventDay} />
                <div style={{ display:'flex', gap:6, marginBottom:12 }}>
                  {[['grille','📅 Grille'],['liste','📋 Liste'],['journal','🕘 Journal']].map(([id,l]) => <button key={id} onClick={() => { setCalView(id); setSelectedDay(null); }} style={{ flex:1, padding:'8px 4px', fontSize:13, fontFamily:'inherit', cursor:'pointer', borderRadius:8, border:`1px solid ${C.border}`, background: calView===id ? C.accent : C.inputBg, color: calView===id ? 'white' : C.text }}>{l}</button>)}
                </div>
                {/* Grille calendrier (glisser à gauche / droite = mois suivant / précédent) */}
                <div {...swipeProps(() => shiftMonth(1), () => shiftMonth(-1))} style={{ display: calView!=='grille' ? 'none' : 'grid', gridTemplateColumns:'repeat(7,minmax(0,1fr))', gap:2, marginBottom:14, touchAction:'pan-y' }}>
                  {CAL_DAYS.map(d => <div key={d} style={{ textAlign:'center', fontSize:11, fontWeight:700, color:C.textMuted, padding:'4px 0' }}>{d}</div>)}
                  {Array(offset).fill(null).map((_,i) => <div key={'e'+i}/>)}
                  {Array(totalDays).fill(null).map((_,i) => {
                    const day=i+1; const ds=dateStr(calYear,calMonth,day);
                    const evs=evsByDay[ds]||[]; const isToday=ds===today; const isSel=ds===selectedDay;
                    return (
                      <div key={ds} onClick={() => setSelectedDay(isSel?null:ds)} style={{ position:'relative', minHeight:84, minWidth:0, background: isSel ? C.accent : isToday ? C.inputBg : 'transparent', border:`1px solid ${isSel ? C.accent : C.rowBorder}`, borderRadius:6, cursor:'pointer', display:'flex', flexDirection:'column', alignItems:'stretch', padding:'3px 1px', transition:'background .15s' }}>
                        <span style={{ alignSelf:'center', fontSize:12, fontWeight: isToday?700:400, color: isSel?'white': isToday?C.accent:C.text }}>{day}</span>
                        {(() => { // Titres dans la grille (comme TimeTree): rendez-vous de plusieurs jours en barre pleine, les autres en pastille; 4 lignes max puis « +N »
                          const MAXR = 4;
                          const bars = multiDayBars(evs, ds, (offset+i)%7, slotOf).slice(0, MAXR);
                          const singles = evs.filter(e => !isMultiDay(e));
                          const shownS = singles.slice(0, Math.max(0, MAXR - bars.length));
                          const shown = bars.filter(x => x.ev).length + shownS.length;
                          const hidden = evs.length - shown;
                          const col = (offset+i)%7;
                          return (<>
                            {bars.map(x => {
                              if (!x.ev) return <div key={'s'+x.slot} style={{ height:15, marginTop:2 }}/>;
                              const color = evColor(x.ev,EV_COLORS,C.accent);
                              const days = eventDays(x.ev); const di = days.indexOf(ds);
                              const remaining = Math.max(1, Math.min(days.length - di, 7 - col));
                              const first = !x.prev; // début de l'événement ou début de semaine: on écrit le titre ici, il déborde sur les jours suivants de la barre
                              return (
                                <div key={x.ev.id} style={{ position:'relative', height:15, marginTop:2, marginLeft:x.prev?-3:1, marginRight:x.next?-3:1, borderRadius:`${x.prev?0:4}px ${x.next?0:4}px ${x.next?0:4}px ${x.prev?0:4}px`, background: isSel?'rgba(255,255,255,.35)':color }}>
                                  {first && <span style={{ position:'absolute', left:3, top:0, zIndex:2, width:`calc(${remaining*100}% + ${(remaining-1)*5}px)`, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', fontSize:10, fontWeight:600, lineHeight:'15px', color:'white' }}>{alertMark(x.ev)}{x.ev.title || 'Sans titre'}</span>}
                                </div>
                              );
                            })}
                            {shownS.map(e => {
                              const color = evColor(e,EV_COLORS,C.accent);
                              return <div key={e.id} style={{ height:15, marginTop:2, marginLeft:1, marginRight:1, padding:'0 2px', boxSizing:'border-box', borderRadius:3, background: isSel?'rgba(255,255,255,.25)':color+'33', borderLeft:`2px solid ${isSel?'white':color}`, overflow:'hidden', textOverflow:'clip', whiteSpace:'nowrap', fontSize:10, fontWeight:600, lineHeight:'15px', color: isSel?'white':C.text, textDecoration: e.status==='cancelled'?'line-through':'none' }}>{alertMark(e)}{e.title || 'Sans titre'}</div>;
                            })}
                            {hidden > 0 && <div style={{ textAlign:'center', fontSize:9, marginTop:1, color: isSel?'rgba(255,255,255,.8)':C.textMuted }}>+{hidden}</div>}
                          </>);
                        })()}
                      </div>
                    );
                  })}
                </div>
                <PushToggle C={C} />
                {/* Bouton ajouter */}
                <button onClick={() => openNewEvent(selectedDay||today)} style={{ width:'100%', padding:12, background:C.accent, border:'none', borderRadius:10, color:'white', fontWeight:700, fontSize:14, cursor:'pointer', marginBottom:12, fontFamily:'inherit' }}>
                  + Ajouter un rendez-vous{selectedDay ? ` — ${selectedDay}` : ''}
                </button>
                {/* Sync status */}
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10 }}>
                  <div style={{ fontSize:11, color:C.textMuted }}>
                    {scheduleSync==='sync'&&'⟳ Sync…'}{scheduleSync==='ok'&&<span style={{color:'#16a34a'}}>✓ Synchronisé</span>}{scheduleSync==='offline'&&<span style={{color:'#c0392b'}}>📵 Hors-ligne</span>}
                  </div>
                  <button onClick={syncSchedule} style={{ padding:'4px 8px', background:C.card, border:`1px solid ${C.border}`, borderRadius:6, color:C.textMuted, cursor:'pointer', fontSize:11, fontFamily:'inherit' }}>🔄</button>
                </div>
                {calView==='grille' && <EvLegend C={C} />}
                {/* Événements du jour sélectionné ou prochains */}
                {calView==='journal' ? <ScheduleLog C={C} events={listSchedule} onOpenEvent={openEventDay} /> : calView==='liste' ? <AgendaList C={C} events={listSchedule} year={calYear} month={calMonth} today={today} onOpen={openEditEvent} /> : selectedDay ? (
                  <DayModal C={C} day={selectedDay} count={dayEvs.length} onClose={() => setSelectedDay(null)} onPrev={() => shiftDay(-1)} onNext={() => shiftDay(1)} onAdd={() => openNewEvent(selectedDay)}>
                  {dayEvs.length === 0 ? (
                    <div style={{ textAlign:'center', color:C.textMuted, fontSize:14, padding:'20px 0' }}>Aucun rendez-vous ce jour</div>
                  ) : dayEvs.map(ev => (
                    <div key={ev.id} style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:10, padding:12, marginBottom:10 }}>
                      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
                        <div style={{ flex:1, minWidth:0, overflowWrap:'anywhere' }}>
                          <div style={{ fontWeight:700, fontSize:14, color:C.text, marginBottom:2 }}>{alertMark(ev)}{ev.title}</div>
                          {ev.clientName && <div style={{ fontSize:12, color:C.textMuted }}>👤 {ev.clientName}</div>}
                          {ev.clientPhone && <div style={{ fontSize:12, color:C.textMuted }}>📞 {ev.clientPhone}</div>}
                          {ev.address && <div style={{ fontSize:12, color:C.textMuted }}>📍 {ev.address}</div>}
                          <div style={{ fontSize:12, color:C.textMuted }}>🕐 {ev.time ? ev.time : 'Toute la journée'}{ev.time && ev.duration ? ` (${ev.duration}h)` : ''}</div>
                          {isMultiDay(ev) && <div style={{ fontSize:12, color:C.accent, fontWeight:700, marginTop:4 }}>📆 Chantier de plusieurs jours : {ev.date} → {ev.endDate}{selectedDay ? ' (' + dayLabel(ev, selectedDay) + ')' : ''}</div>}
                          {ev.notes && <div style={{ fontSize:12, color:C.textMuted, marginTop:4, fontStyle:'italic', overflowWrap:'anywhere' }}>{ev.notes}</div>}
                      <EventExtras ev={ev} C={C} />
                      <MatAlerts ev={ev} C={C} onUpdate={(f) => updateScheduleEvent(ev.id, f)} /><TimeClock ev={ev} C={C} onUpdate={(f) => updateScheduleEvent(ev.id, f)} onLeave={leaveSite} />
<JobCosts ev={ev} C={C} history={liveHistory} onOpenList={(entry) => openListFromEvent(entry, ev)} onDeleteList={deleteListFromEvent} /><button onClick={(e) => { e.stopPropagation(); newListForEvent(ev); }} style={{ marginTop: 6, padding: '8px 10px', borderRadius: 8, border: `1px dashed ${C.border}`, background: 'transparent', color: C.textMuted, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}>➕ Nouvelle liste de matériel</button>
                        </div>
                        <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:6 }}>
                          {typeOf(ev) && <span style={{ fontSize:11, fontWeight:700, color:'white', background:typeOf(ev).color, borderRadius:4, padding:'2px 7px' }}>{typeOf(ev).label}</span>}
                          <span style={{ fontSize:11, fontWeight:700, color:'white', background:EV_COLORS[ev.status]||C.accent, borderRadius:4, padding:'2px 7px' }}>{EV_LABELS[ev.status]||ev.status}</span>
                        </div>
                      </div>
                      <div style={{ display:'flex', gap:6, marginTop:10, flexWrap:'wrap' }}>
                        <button onClick={() => openEditEvent(ev)} style={{ flex:1, padding:'8px 0', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:12, cursor:'pointer', fontFamily:'inherit' }}>✏️ Modifier</button>
                        {ev.needsSignature && !ev.signature && <button onClick={() => setSigState({ eventId:ev.id })} style={{ flex:1, padding:'8px 0', background:'#d97706', border:'none', borderRadius:8, color:'white', fontSize:12, fontWeight:700, cursor:'pointer', fontFamily:'inherit' }}>✍️ Signature</button>}
                        {ev.signature && <button onClick={() => setSigState({ eventId:ev.id, viewOnly:true, sigData:ev.signature })} style={{ flex:1, padding:'8px 0', background:'#16a34a', border:'none', borderRadius:8, color:'white', fontSize:12, cursor:'pointer', fontFamily:'inherit' }}>✅ Signé</button>}
                        {ev.clientEmail && (
                          <button
                            onClick={() => sendEventReminder(ev, 'reminder')}
                            disabled={reminderSending[ev.id+'_reminder']==='sending'}
                            style={{ flex:1, minWidth:80, padding:'8px 0', background: reminderSending[ev.id+'_reminder']==='ok'?'#16a34a': reminderSending[ev.id+'_reminder']==='err'?'#c0392b':'#0c2240', border:'none', borderRadius:8, color:'white', fontSize:12, cursor:'pointer', fontFamily:'inherit', opacity: reminderSending[ev.id+'_reminder']==='sending'?0.7:1 }}
                          >{reminderSending[ev.id+'_reminder']==='sending'?'⏳':reminderSending[ev.id+'_reminder']==='ok'?'✅ Envoyé':reminderSending[ev.id+'_reminder']==='err'?'❌ Erreur':'📧 Rappel'}</button>
                        )}
                        {ev.clientEmail && (
                          <button
                            onClick={() => sendEventReminder(ev, 'confirmation')}
                            disabled={reminderSending[ev.id+'_confirmation']==='sending'}
                            style={{ flex:1, minWidth:90, padding:'8px 0', background: reminderSending[ev.id+'_confirmation']==='ok'?'#16a34a': reminderSending[ev.id+'_confirmation']==='err'?'#c0392b':'#1a6bb5', border:'none', borderRadius:8, color:'white', fontSize:12, cursor:'pointer', fontFamily:'inherit', opacity: reminderSending[ev.id+'_confirmation']==='sending'?0.7:1 }}
                          >{reminderSending[ev.id+'_confirmation']==='sending'?'⏳':reminderSending[ev.id+'_confirmation']==='ok'?'✅ Envoyé':reminderSending[ev.id+'_confirmation']==='err'?'❌ Erreur':'✅ Confirmer'}</button>
                        )}
                        <button onClick={() => { if(window.confirm('Supprimer ce rendez-vous?')) deleteScheduleEvent(ev.id); }} style={{ padding:'8px 12px', background:'transparent', border:`1px solid #c0392b`, borderRadius:8, color:'#c0392b', fontSize:12, cursor:'pointer', fontFamily:'inherit' }}>🗑️</button>
                        <button onClick={() => { setClientName(ev.clientName || ''); setJobAddress(ev.address || ''); setJobDesc(ev.notes || ev.title || ''); setTab('parse'); }} style={{ padding:'6px 10px', background:'#1b5e20', border:'none', borderRadius:8, color:'white', fontSize:12, cursor:'pointer', fontWeight:700, marginLeft:4 }}>Facturer</button>
                        <button onClick={()=>sendAgreement(ev)} style={{padding:'6px 10px',background:agreementMap[ev.id]?'#546e7a':'#0d47a1',border:'none',borderRadius:8,color:'white',fontSize:12,cursor:'pointer',fontWeight:700,marginLeft:4}}>{agreementMap[ev.id]?'Renvoyer ↺':'Entente'}</button>
                        {agreementMap[ev.id] && agreementMap[ev.id].status !== 'signed' && (<span title="Cliquer pour actualiser" style={{display:'inline-flex',alignItems:'center',fontSize:11,padding:'3px 9px',borderRadius:10,background:'#fff3cd',color:'#92400e',fontWeight:700,marginLeft:4,border:'1px solid #fbbf24',cursor:'pointer'}} onClick={()=>checkAgreementStatus(ev.id)}>En attente</span>)}
                        {agreementMap[ev.id] && agreementMap[ev.id].status === 'signed' && (<span style={{display:'inline-flex',alignItems:'center',fontSize:11,padding:'3px 9px',borderRadius:10,background:'#d1fae5',color:'#065f46',fontWeight:700,marginLeft:4,border:'1px solid #34d399'}}>{'\u2713 Sign\u00e9'}</span>)}
                      </div>
                    </div>
                  ))}
                  </DayModal>
                ) : (
                  <div>
                    <div style={{ fontSize:12, fontWeight:700, color:C.textMuted, textTransform:'uppercase', letterSpacing:1, marginBottom:8 }}>Prochains rendez-vous</div>
                    {upcoming.length===0 ? <div style={{ textAlign:'center', color:C.textMuted, fontSize:14, padding:'20px 0' }}>Aucun rendez-vous à venir</div> : upcoming.map(ev => (
                      <div key={ev.id} onClick={() => { setCalYear(parseInt(ev.date.slice(0,4))); setCalMonth(parseInt(ev.date.slice(5,7))-1); setSelectedDay(ev.date); }} style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:10, padding:'10px 12px', marginBottom:8, cursor:'pointer', borderLeft:`4px solid ${evColor(ev,EV_COLORS,C.accent)}` }}>
                        <div style={{ fontWeight:700, fontSize:13, color:C.text }}>{ev.title}</div>
                        <div style={{ fontSize:12, color:C.textMuted }}>{ev.date}{isMultiDay(ev) ? ' → ' + ev.endDate : ''}{ev.time ? ' à ' + ev.time : ' · toute la journée'}{ev.clientName ? ` — ${ev.clientName}` : ''}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* HISTORY TAB - mobile */}
          {showShopping && <ShoppingList C={C} items={invoiceItems} title={[clientName, jobDesc].filter(Boolean).join(' — ')} onClose={() => setShowShopping(false)} />}
          {tab === 'achats' && <React.Suspense fallback={<div style={{ padding: 24, color: C.textMuted }}>Chargement…</div>}><Achats C={C} isMobile={true} catalog={{ ...PRODUCTS, ...customProducts }} onUpdateCost={updateProductCost} onCreateProduct={createProductFromSupplier} categories={Object.keys(CAT_COLORS)} events={listSchedule} /></React.Suspense>}
          {tab === 'stock' && <React.Suspense fallback={<div style={{ padding: 24, color: C.textMuted }}>Chargement…</div>}><Stock C={C} catalog={{ ...PRODUCTS, ...customProducts }} /></React.Suspense>}
          {tab === 'finances' && <React.Suspense fallback={<div style={{ padding: 24, color: C.textMuted }}>Chargement…</div>}><Finances C={C} isMobile={true} /></React.Suspense>}
          {tab === 'history' && (
            <div>
              {emptyCleanBtn()}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>
                  🕐 Listes sauvegardées ({listHistory.length})
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {historySync === 'sync' && <div style={{ fontSize: 11, color: C.textMuted }}>⟳ Sync…</div>}
                  {historySync === 'ok' && <div style={{ fontSize: 11, color: '#16a34a' }}>✓ Synchronisé</div>}
                  {historySync === 'offline' && <div style={{ fontSize: 11, color: '#c0392b' }}>📵 Hors-ligne</div>}
                  <button onClick={() => syncHistory()} disabled={historySync === 'sync'} style={{ padding: '5px 10px', background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 11, touchAction: 'manipulation', opacity: historySync === 'sync' ? 0.5 : 1 }}>🔄</button>
                </div>
              </div>
              {listHistory.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: C.textLight, fontSize: 14 }}>
                  Aucune liste sauvegardée pour l'instant.<br/>Analysez une liste pour commencer.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {listHistory.map(entry => {
                    const d = new Date(entry.savedAt);
                    const dateStr = d.toLocaleDateString('fr-CA', { month: 'short', day: 'numeric' });
                    const timeStr = d.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
                    const isEditing = editingHistoryId === entry.id;
                    return (
                      <div key={entry.id} style={{ background: C.card, border: `1px solid ${isEditing ? C.accent : C.border}`, borderRadius: 12, padding: 14 }}>
                        {isEditing ? (
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: C.accent, marginBottom: 10 }}>✏️ Modifier les infos client</div>
                            {[['Client', 'clientName'], ['Description', 'jobDesc'], ['Facture #', 'invoiceNum']].map(([label, key]) => (
                              <div key={key} style={{ marginBottom: 8 }}>
                                <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 3 }}>{label}</div>
                                <input
                                  value={editHistoryForm[key]}
                                  onChange={e => setEditHistoryForm(f => ({ ...f, [key]: e.target.value }))}
                                  style={{ width: '100%', boxSizing: 'border-box', background: C.bg, border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 10px', color: C.text, fontFamily: 'inherit', fontSize: 13, outline: 'none' }}
                                />
                              </div>
                            ))}
                            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                              <button onClick={() => updateHistoryEntry(entry.id, editHistoryForm)} style={{ flex: 1, padding: '9px', background: C.accent, border: 'none', borderRadius: 8, color: 'white', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, touchAction: 'manipulation' }}>
                                ✓ Sauvegarder
                              </button>
                              <button onClick={() => setEditingHistoryId(null)} style={{ padding: '9px 14px', background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, touchAction: 'manipulation' }}>
                                Annuler
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                              <div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{histLabel(entry)}</div>
                                {entry.jobDesc && <div style={{ fontSize: 11, color: C.textMuted, marginTop: 1 }}>{entry.jobDesc}</div>}
                                {entry.invoiceNum && <div style={{ fontSize: 11, color: C.textLight, marginTop: 1 }}>Facture #{entry.invoiceNum}</div>}
                                <div style={{ fontSize: 11, color: C.textLight, marginTop: 2 }}>{dateStr} à {timeStr} · {entry.items.length} items</div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: 15, fontWeight: 700, color: C.accent }}>{new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(entry.total)}</div>
                                <div style={{ fontSize: 10, color: C.textLight }}>TPS+TVQ incl.</div>
                              </div>
                            </div>
                            <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 10, lineHeight: 1.6 }}>
                              {entry.items.slice(0, 3).map(i => `${i.qty}× ${i.product.name}`).join(' · ')}
                              {entry.items.length > 3 && ` · +${entry.items.length - 3} autres`}
                            </div>
                            <div style={{ marginBottom: 10 }}>
                              <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 3 }}>🔗 Chantier du calendrier</div>
                              <EventSelect C={C} events={listSchedule} value={entry.eventId} onChange={(v) => { updateHistoryEntry(entry.id, { eventId: v }); refreshJobCosts(); }} style={{ width: '100%', boxSizing: 'border-box', background: C.bg, border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 10px', color: C.text, fontFamily: 'inherit', fontSize: 13 }} />
                            </div>
                            {(() => { const ch = chainOf(listHistory, entry); if (ch.length < 2) return null; const head = ch[ch.length - 1]; return <div style={{ marginBottom: 8, fontSize: 12, fontWeight: 700, color: head.id === entry.id ? '#7c3aed' : C.textMuted }}>{head.id === entry.id ? `🔖 V${verOf(entry)}: version à jour` : `🔖 V${verOf(entry)}: ancienne version, remplacée par V${verOf(head)} (jamais modifiée)`}</div>; })()}
                            <StockDeduct C={C} entry={entry} history={listHistory} moves={stockMoves} onChanged={loadStockMoves} />
                            <div style={{ display: 'flex', gap: 8 }}>
                              <button onClick={() => loadFromHistory(entry)} style={{ flex: 1, padding: '10px', background: C.accent, border: 'none', borderRadius: 8, color: 'white', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, touchAction: 'manipulation' }}>
                                ↩ Charger
                              </button>
                              {pdfHistBtn(entry, { padding: '10px 12px', borderRadius: 8, fontSize: 13 })}
                              <button onClick={() => { setEditingHistoryId(entry.id); setEditHistoryForm({ clientName: entry.clientName || '', jobDesc: entry.jobDesc || '', invoiceNum: entry.invoiceNum || '' }); }} style={{ padding: '10px 12px', background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, touchAction: 'manipulation' }}>
                                ✏️
                              </button>
                              <button onClick={() => deleteFromHistory(entry.id)} style={{ padding: '10px 12px', background: '#fdecea', border: '1px solid #f5c6c6', borderRadius: 8, color: '#c0392b', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, touchAction: 'manipulation' }}>
                                ✕
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* MARGINS TAB - mobile */}
          {tab === 'margins' && (() => {
            const cats = Object.keys(CAT_COLORS); // toutes les catégories (ROUGH UPONOR, PROPRESS, FONTE, CUIVRE, NOUVEAUX ITEMS inclus)
            return (
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 8 }}>Marges par catégorie</div>
                {marginTools()}
                {cats.map(cat => {
                  const current = categoryMargins[cat] ?? DEFAULT_MARGINS[cat];
                  return (
                    <div key={cat} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16, marginBottom: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 10, height: 10, borderRadius: '50%', background: CAT_COLORS[cat], display: 'inline-block' }} />
                          <span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{cat}</span>
                        </div>
                        <span style={{ textAlign: 'right' }}><span style={{ fontSize: 20, fontWeight: 700, color: CAT_COLORS[cat] }}>{Math.round(current * 100)}%</span><span style={{ display: 'block', fontSize: 11, color: C.textMuted }}>= coût + {Math.round((1 / (1 - current) - 1) * 100)} %</span></span>
                      </div>
                      <input type="range" min="1" max="60" value={Math.round(current * 100)} onChange={e => saveCategoryMargins({ ...categoryMargins, [cat]: parseFloat(e.target.value) / 100 })} style={{ width: '100%', accentColor: CAT_COLORS[cat], cursor: 'pointer' }} />
                    </div>
                  );
                })}
                <Palmares C={C} history={liveHistory} />
              </div>
            );
          })()}
        </div>

        {/* MODALS HORAIRE - mobile */}
        {showEvForm && <EventFormModal C={C} evForm={evForm} setEvForm={setEvForm} editingEvId={editingEvId} saveEventForm={saveEventForm} events={listSchedule} onClose={()=>{setShowEvForm(false);setEditingEvId(null);setEvForm(EMPTY_EV_FORM);}} />}
        <WhoPrompt C={C} />
        <AssistantChat C={C} isMobile={true} />
        {showAccounts && <AccountMenu C={C} onClose={() => setShowAccounts(false)} onLogout={doLogout} />}
        <SheetHost C={C} products={{ ...PRODUCTS, ...customProducts }} onUpdateCost={updateProductCost} onSetRings={setProductRings} onSetMargin={setProductMargin} catMargin={(cat) => categoryMargins[cat] ?? DEFAULT_MARGINS[cat] ?? 0.30} onAdd={(code) => { addProduct(code, 1); if (pendingReviewRef.current.length === 0) setTab('invoice'); }} />
        <ArriveAssistant C={C} events={listSchedule} today={new Date().toLocaleDateString('en-CA')} onArrive={arriveAt} onLeave={leaveAt} onOpenEvent={openEventDay} />
{sigState.eventId && <SigPadModal C={C} sigState={sigState} event={listSchedule.find(e=>e.id===sigState.eventId)} onClose={()=>setSigState(EMPTY_SIG_STATE)} onSave={(canvasEl)=>saveSig(canvasEl,sigState.eventId)} sigCanvasRef={sigCanvasRef} startSig={startSig} />}

        {/* CATEGORY DROPDOWN CLOSE - click outside */}
        {/* Category bottom sheet - mobile */}
    {editingCategoryFor !== null && (
      <>
        <div onClick={() => setEditingCategoryFor(null)} style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,0.5)' }} />
        <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 401, background: '#1e293b', borderRadius: '20px 20px 0 0', paddingBottom: 32 }}>
          <div style={{ width: 36, height: 4, borderRadius: 2, background: '#475569', margin: '12px auto 4px' }} />
          <div style={{ fontSize: 12, color: '#94a3b8', padding: '12px 20px 8px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>Catégorie</div>
          <div style={{ maxHeight: '55vh', overflowY: 'auto' }}>
            {[...Object.keys(CAT_COLORS), ...customCategories.map(cc => cc.name)].map(cat => (
              <div key={cat} onClick={() => { const upd = { ...categoryOverrides, [editingCategoryFor]: cat }; setCategoryOverrides(upd); localStorage.setItem('catOverrides', JSON.stringify(upd)); setEditingCategoryFor(null); }}
                style={{ padding: '14px 20px', fontSize: 15, fontWeight: 600,
                  color: CAT_COLORS[cat] || (customCategories.find(cc => cc.name === cat) || {}).color || '#7c3aed',
                  borderBottom: '1px solid #0f172a' }}>
                {cat}
              </div>
            ))}
            <div onClick={() => { setShowNewCatForm(true); setEditingCategoryFor(null); }}
              style={{ padding: '14px 20px', fontSize: 15, color: '#94a3b8', borderTop: '1px solid #334155' }}>
              + Nouvelle catégorie...
            </div>
          </div>
        </div>
      </>
    )}

        {/* NEW CATEGORY MODAL */}
        {showNewCatForm && (
          <div onClick={() => setShowNewCatForm(false)} style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div onClick={e => e.stopPropagation()} style={{ background: '#1e293b', borderRadius: 14, padding: 28, minWidth: 320, border: '1px solid #334155' }}>
              <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 20, color: '#f1f5f9' }}>Nouvelle catégorie</div>
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>Nom</div>
                <input value={newCatName} onChange={e => setNewCatName(e.target.value.toUpperCase())} placeholder="EX: NOUVEAU TYPE" style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#f1f5f9', fontSize: 14, boxSizing: 'border-box' }} />
              </div>
              <div style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>Couleur</div>
                <input type="color" value={newCatColor} onChange={e => setNewCatColor(e.target.value)} style={{ width: 48, height: 36, border: '2px solid #334155', borderRadius: 6, cursor: 'pointer', background: 'none' }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: newCatColor }}>{newCatName || 'EXEMPLE'}</span>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => { if (!newCatName.trim()) return; const upd = [...customCategories, { name: newCatName.trim(), color: newCatColor }]; setCustomCategories(upd); localStorage.setItem('customCats', JSON.stringify(upd)); setNewCatName(''); setShowNewCatForm(false); }} style={{ flex: 1, padding: '10px', borderRadius: 8, background: '#7c3aed', color: 'white', border: 'none', cursor: 'pointer', fontWeight: 700 }}>Créer</button>
                <button onClick={() => setShowNewCatForm(false)} style={{ flex: 1, padding: '10px', borderRadius: 8, background: 'transparent', color: '#94a3b8', border: '1px solid #334155', cursor: 'pointer' }}>Annuler</button>
              </div>
            </div>
          </div>
        )}

        {/* RAPPORT TAB */}
        {tab === 'rapport' && (
          <div style={{ padding: '20px 16px', maxWidth: 700, margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ fontWeight: 700, fontSize: 22, color: '#f1f5f9' }}>Liste de réapprovisionnement</div>
              <div style={{ display: 'flex', gap: 8 }}><button onClick={() => window.print()} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: '#1e40af', border: 'none', borderRadius: 8, color: 'white', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>🖨️ Imprimer PDF</button><button onClick={() => { if (window.confirm('Recommencer le rapport de cette semaine?')) { const now = new Date(); const jan1 = new Date(now.getFullYear(), 0, 1); const week = Math.ceil(((now - jan1) / 86400000 + jan1.getDay() + 1) / 7); const wKey = 'report_' + now.getFullYear() + '_' + String(week).padStart(2, '0'); localStorage.removeItem(wKey); fetch('/api/report-data' + '?key=' + wKey, { method: 'DELETE' }).catch(() => {}); setRapportData({}); } }} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: '#dc2626', border: 'none', borderRadius: 8, color: 'white', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>🔄 Recommencer</button></div>
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 20 }}>Items vendus cette semaine — triés par quantité</div>
            {rapportLoading && <div style={{ color: '#94a3b8', textAlign: 'center', padding: 40 }}>Chargement...</div>}
            {!rapportLoading && rapportData && rapportData.items && rapportData.items.length > 0 && (
              <div>
                <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 140, background: '#0f172a', borderRadius: 10, padding: 16, border: '1px solid #334155' }}>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>PRODUITS UNIQUES</div>
                    <div style={{ fontSize: 24, fontWeight: 700, color: '#f1f5f9' }}>{rapportData.items.length}</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 140, background: '#0f172a', borderRadius: 10, padding: 16, border: '1px solid #334155' }}>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>QTÉ TOTALE</div>
                    <div style={{ fontSize: 24, fontWeight: 700, color: '#3b82f6' }}>{rapportData.items.reduce((s, it) => s + (it.qty || 0), 0)}</div>
                  </div>
                </div>
                {(() => {
                  const sorted = [...rapportData.items].sort((a, b) => (b.qty || 0) - (a.qty || 0));
                  const cats = {};
                  sorted.forEach(it => { const c = it.category || 'Autre'; if (!cats[c]) cats[c] = []; cats[c].push(it); });
                  return Object.entries(cats).map(([cat, items]) => (
                    <div key={cat} style={{ marginBottom: 16 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1 }}>{cat} ({items.length})</div>
                      <div style={{ background: '#0f172a', borderRadius: 10, border: '1px solid #334155', overflow: 'hidden' }}>
                        {items.map((it, i) => (
                          <div key={it.code} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderBottom: i < items.length - 1 ? '1px solid #1e293b' : 'none' }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 13, fontWeight: 600, color: '#f1f5f9' }}>{it.name}</div>
                              <div style={{ fontSize: 11, color: '#64748b' }}>#{it.code}{it.dim ? ' · ' + it.dim : ''}</div>
                            </div>
                            <div style={{ background: '#1e40af', color: 'white', fontWeight: 700, fontSize: 14, padding: '4px 12px', borderRadius: 8, minWidth: 40, textAlign: 'center' }}>{it.qty}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            )}
            {!rapportLoading && (!rapportData || !rapportData.items || rapportData.items.length === 0) && (
              <div style={{ textAlign: 'center', padding: '60px 20px', color: '#475569' }}>
                <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
                <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>Aucune donnée cette semaine</div>
                <div style={{ fontSize: 13 }}>Ajoutez des factures au rapport depuis l'onglet facture pour voir la liste ici.</div>
              </div>
            )}
          </div>
        )}


        {/* Bottom Nav */}
        <BottomNav C={C} themeName={themeName} tab={tab} tabs={mTabs} mainIds={['parse', 'invoice', 'schedule', 'catalog']} badges={{ invoice: invoiceItems.length }}
          onSelect={(id) => { setTab(id); if (id === 'history') syncHistory(); if (id === 'catalog') syncCatalog(); if (id === 'schedule') syncSchedule(); }} />
      </div>
    );
  }

  // ── DESKTOP LAYOUT ────────────────────────────────────────────────────────
  return (
    <div className={"app-root theme-" + themeName} style={{ "--app-bg": C.bg, minHeight: "100vh", background: C.bg, fontFamily: "system-ui, -apple-system, sans-serif", color: C.text }}>
      {/* Header */}
      <div className="app-hdr" style={{ background: C.headerBg || C.header, padding: "0 24px", boxShadow: "0 2px 8px rgba(0,0,0,0.15)" }}>
        <div style={{ maxWidth: 1360, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, height: 60 }}>
          <img src={process.env.PUBLIC_URL + '/logo-wide.svg'} alt="Révolution Plomberie" style={{ height: 40, filter: 'brightness(0) invert(1)', display: 'block' }} />
          <div style={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "nowrap" }}>
            {[["parse", "📋 Notes"], ["invoice", `📦 Liste matériel (${invoiceItems.length})`], ["schedule", `📅 Horaire (${listSchedule.length})`], ["catalog", "🗂️ Catalogue"], ["history", `🕐 Historique (${listHistory.length})`], ["achats", "🧾 Achats"], ["stock", "🗃️ Stock"], ["finances", "💰 Finances"], ["margins", "📊 Marges"], ["rapport", "📋 Rapport"]].map(([id, label]) => (
              <button key={id} onClick={() => { setTab(id); if (id === 'history') syncHistory(); if (id === 'catalog') syncCatalog(); if (id === 'schedule') syncSchedule(); }} style={{
                padding: "8px 11px", whiteSpace: "nowrap", background: tab === id ? C.accent : "transparent",
                border: "none",
                borderRadius: 8, color: tab === id ? "white" : "rgba(255,255,255,0.82)",
                cursor: "pointer", fontSize: 13, fontFamily: "inherit", fontWeight: tab === id ? 600 : 400
              }}>{label}</button>
            ))}
            <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: 8 }}>
              {isMobile && (
                <button onClick={() => setMobileView('mobile')} style={{ padding: "8px 12px", background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 6, color: "white", cursor: "pointer", fontSize: 13, fontFamily: "inherit" }}>📱</button>
              )}
              <button onClick={() => setShowAccounts(true)} style={{ padding: "8px 12px", background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 6, color: "white", cursor: "pointer", fontSize: 13, fontFamily: "inherit" }}>🔒</button>
              <div style={{ position: "relative" }}>
                <button onClick={() => setShowThemes(p => !p)} style={{ padding: "8px 12px", background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 6, color: "white", cursor: "pointer", fontSize: 16, fontFamily: "inherit" }}>🎨</button>
                {showThemes && (
                  <div style={{ position: "absolute", right: 0, top: 44, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: 8, zIndex: 100, minWidth: 140, boxShadow: "0 4px 16px rgba(0,0,0,0.15)" }}>
                    {Object.entries(THEMES).map(([key, t]) => (
                      <button key={key} onClick={() => { setThemeName(key); setShowThemes(false); }} style={{ display: "block", width: "100%", padding: "8px 12px", background: themeName === key ? C.accent : "transparent", border: "none", borderRadius: 5, color: themeName === key ? "white" : C.text, cursor: "pointer", fontSize: 13, fontFamily: "inherit", textAlign: "left", fontWeight: themeName === key ? 600 : 400 }}>{t.name}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "28px 24px" }}>

        {/* PARSE TAB */}
        {tab === "parse" && (
          <div>
            {leaveBannerEl}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.5, color: C.accent, textTransform: "uppercase" }}>Notes Apple / Takeoff</div>
                  {notesText.trim() && (
                    <button onClick={() => setNotesText('')} style={{ padding: "4px 12px", background: "transparent", border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: "pointer", fontFamily: "inherit", fontSize: 12 }}>🗑️ Effacer</button>
                  )}
                </div>
                <textarea
                  value={notesText}
                  onChange={e => setNotesText(e.target.value)}
                  placeholder="Collez votre liste de matériaux ici..."
                  style={{
                    width: "100%", height: 340, background: C.card, border: `1px solid ${C.border}`,
                    borderRadius: 10, padding: 16, color: C.text, fontFamily: "inherit",
                    fontSize: 13, resize: "vertical", outline: "none", boxSizing: "border-box",
                    boxShadow: "0 1px 4px rgba(0,0,0,0.06)"
                  }}
                />
                <button
                  onClick={handleParse}
                  disabled={parsing}
                  style={{
                    marginTop: 12, width: "100%", padding: 14,
                    background: parsing ? C.textLight : C.accent,
                    border: "none", borderRadius: 8, color: "white",
                    fontSize: 14, fontFamily: "inherit",
                    cursor: parsing ? "not-allowed" : "pointer", fontWeight: 700,
                    boxShadow: parsing ? "none" : "0 2px 6px rgba(26,107,181,0.3)"
                  }}
                >
                  {parsing ? "⏳ Analyse en cours..." : "⚡ Analyser avec l'IA"}
                </button>
                {parseError && <div style={{ marginTop: 8, color: "#c0392b", fontSize: 12, background: "#fdecea", padding: "8px 12px", borderRadius: 6 }}>{parseError}</div>}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.5, color: C.textMuted, marginBottom: 10, textTransform: "uppercase" }}>Guide d'utilisation</div>
                <div style={{ background: C.card, borderRadius: 10, padding: 20, border: `1px solid ${C.border}`, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
                  <div style={{ fontSize: 13, lineHeight: 2, color: C.textMuted }}>
                    <div style={{ color: C.accent, marginBottom: 8, fontWeight: 600 }}>Comment ça fonctionne:</div>
                    <div>1. Copiez votre liste depuis Apple Notes</div>
                    <div>2. Collez le texte dans la zone à gauche</div>
                    <div>3. Cliquez "Analyser avec l'IA"</div>
                    <div>4. Confirmez les items incertains si demandé</div>
                    <div>5. Vérifiez et modifiez la facture générée</div>
                    <div style={{ color: C.accent, marginTop: 12, marginBottom: 8, fontWeight: 600 }}>Formats acceptés:</div>
                    <div style={{ fontFamily: "monospace", background: C.inputBg, padding: 12, borderRadius: 6, fontSize: 12, color: C.text, border: `1px solid ${C.border}` }}>
                      <div>• "6x coude 90 1.5"</div>
                      <div>• "2.5 longueurs 3/4 uponor"</div>
                      <div>• "1003 x 3" (code direct)</div>
                      <div>• "valve antibelier uponor"</div>
                    </div>
                    <div style={{ color: C.textLight, marginTop: 12, fontSize: 11 }}>
                      {Object.keys({...PRODUCTS,...customProducts}).length} produits · TPS 5% · TVQ 9.975%
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* REVIEW PANEL - uncertain items */}
            {pendingReview.length > 0 && (
              <div style={{ marginTop: 24 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: "#e67e22", marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ background: "#e67e22", color: "white", borderRadius: "50%", width: 24, height: 24, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>{pendingReview.length}</span>
                  Item{pendingReview.length > 1 ? "s" : ""} à confirmer — L'IA n'est pas certaine, choisissez le bon produit:
                </div>
                {reviewNag && <div style={{ fontSize: 13, color: C.text, background: '#e67e2218', borderRadius: 8, padding: '8px 10px', marginBottom: 10 }}>📋 La liste s'ouvrira dès que tous les items seront confirmés (ou ignorés).</div>}
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {pendingReview.map(r => (
                    <div key={r.id} style={{ background: C.card, border: `2px solid #e67e22`, borderRadius: 10, padding: 16, boxShadow: "0 2px 8px rgba(0,0,0,0.08)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                        <div>
                          <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 4 }}>Texte original:</div>
                          <div style={{ fontSize: 14, fontWeight: 600, color: C.text, fontStyle: "italic" }}>"{r.note}"</div>
                          <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>Quantité: <strong>{r.qty}</strong>{r.matches.length > 0 && <> · Confiance IA: <strong style={{ color: r.confidence >= 0.6 ? "#e67e22" : "#c0392b" }}>{Math.round(r.confidence * 100)}%</strong></>}</div>
                        </div>
                        <button onClick={() => skipReviewItem(r.id)} style={{ padding: "4px 10px", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 5, color: C.textMuted, cursor: "pointer", fontSize: 12, fontFamily: "inherit" }}>
                          Ignorer
                        </button>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, Math.min(r.matches.length, 3))}, 1fr)`, gap: 8 }}>
                        {r.matches.slice(0, 3).map((m, idx) => (
                          <button key={m.code} onClick={() => confirmReviewItem(r.id, m.code)} style={{
                            padding: "10px 12px", background: idx === 0 ? C.accent + "15" : C.inputBg,
                            border: `2px solid ${idx === 0 ? C.accent : C.border}`,
                            borderRadius: 8, cursor: "pointer", fontFamily: "inherit", textAlign: "left",
                            transition: "all 0.1s"
                          }}>
                            {idx === 0 && <div style={{ fontSize: 9, fontWeight: 700, color: C.accent, marginBottom: 4, letterSpacing: 1 }}>MEILLEUR CHOIX</div>}
                            <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 3 }}>{m.product.name}</div>
                            <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 4 }}>#{m.code} · {m.product.dim}</div>
                            <div style={{ fontSize: 11, padding: "1px 6px", borderRadius: 3, display: "inline-block", background: (CAT_COLORS[m.product.category] || C.accent) + "22", color: CAT_COLORS[m.product.category] || C.accent, fontWeight: 600 }}>{m.product.category}</div>
                            <div style={{ fontSize: 13, fontWeight: 700, color: C.accent, marginTop: 4 }}>{fmt(m.product.sell)}</div>
                            {m.reason && <div style={{ fontSize: 10, color: C.textMuted, marginTop: 4, fontStyle: "italic" }}>{m.reason}</div>}
                          </button>
                        ))}
                      </div>
                      {r.matches.length === 0 && <div style={{ fontSize: 12, color: "#c0392b" }}>Rien de trouvé dans ton catalogue.</div>}
                      {renderSuggest(r)}
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 16, padding: "10px 14px", borderRadius: 6, background: "#e67e2218", border: "1px solid #e67e22", color: C.text, fontSize: 13 }}>
                  Confirme ou ignore {pendingReview.length > 1 ? `les ${pendingReview.length} items` : "l'item"} ci-dessus: la liste s'ouvrira toute seule ensuite.
                </div>
              </div>
            )}
          </div>
        )}

        {/* INVOICE TAB */}
        {tab === "invoice" && (
          <div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 16, marginBottom: 24 }}>
              {[
                ["Facture #", invoiceNum, setInvoiceNum],
                ["Client / Société", clientName, setClientName],
                ["Adresse des travaux", jobAddress, setJobAddress],
                ["Description du travail", jobDesc, setJobDesc],
              ].map(([label, val, setter]) => (
                <div key={label}>
                  <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1, color: C.textMuted, marginBottom: 6, textTransform: "uppercase" }}>{label}</div>
                  <input
                    value={val}
                    onChange={e => setter(e.target.value)}
                    style={{
                      width: "100%", background: C.card, border: `1px solid ${C.border}`,
                      borderRadius: 6, padding: "9px 12px", color: C.text,
                      fontFamily: "inherit", fontSize: 13, outline: "none", boxSizing: "border-box",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.05)"
                    }}
                  />
                </div>
              ))}
            </div>

            <div id="invoice-print">
              <div style={{ background: C.card, borderRadius: 10, border: `1px solid ${C.border}`, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.07)" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "#e8f2fb" }}>
                      {["Code", "Dim", "Description", "Catégorie", "Qté", "Prix unit.", "Total", ""].map(h => (
                        <th key={h} style={{ padding: "12px 16px", fontSize: 11, fontWeight: 600, letterSpacing: 0.5, color: C.textMuted, textAlign: "left", borderBottom: `1px solid ${C.border}` }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceItems.length === 0 && (
                      <tr><td colSpan={8} style={{ padding: 40, textAlign: "center", color: C.textLight, fontSize: 13 }}>
                        Aucun article — parsez vos notes ou ajoutez depuis le catalogue
                      </td></tr>
                    )}
                    {invoiceItems.map((item, idx) => (
                      <tr key={item.id} style={{ borderBottom: `1px solid ${C.rowBorder}`, background: idx % 2 === 0 ? C.card : C.rowAlt }}>
                        <td style={{ padding: "10px 16px", fontSize: 12, color: C.textLight }}>{item.product.code}</td>
                        <td style={{ padding: "10px 16px", fontSize: 12, color: C.textMuted }}>{item.product.dim}</td>
                        <td onClick={sheetClick(item.product.code)} style={{ padding: "10px 16px", fontSize: 13, color: C.text, fontWeight: 500, cursor: "pointer" }}>{item.product.name}</td>
                        <td style={{ padding: "10px 16px" }}>
                          <span style={{ fontSize: 10, fontWeight: 600, padding: "2px 8px", borderRadius: 4, background: CAT_COLORS[item.product.category] + "22", color: CAT_COLORS[item.product.category] }}>
                            {item.product.category}
                          </span>
                        </td>
                        <td style={{ padding: "10px 16px" }}>
                          <input
                            type="number"
                            value={item.qty}
                            onChange={e => updateQty(item.id, e.target.value)}
                            onBlur={e => commitQty(item.id, e.target.value)}
                            step="0.25"
                            min="0"
                            style={{
                              width: 70, background: C.inputBg, border: `1px solid ${C.border}`,
                              borderRadius: 5, padding: "4px 8px", color: C.text,
                              fontFamily: "inherit", fontSize: 13, textAlign: "center", outline: "none"
                            }}
                          />
                        </td>
                        <td style={{ padding: "10px 16px", fontSize: 13, color: C.textMuted }}>{fmt(item.product.sell)}</td>
                        <td style={{ padding: "10px 16px", fontSize: 13, fontWeight: 700, color: C.accent }}>{fmt(item.qty * item.product.sell)}</td>
                        <td style={{ padding: "10px 16px" }}>
                          <button onClick={() => removeItem(item.id)} style={{ background: "none", border: "none", color: C.textLight, cursor: "pointer", fontSize: 16, padding: 0 }}>✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
                <div style={{ width: 340, background: C.card, borderRadius: 10, border: `1px solid ${C.border}`, padding: 20, boxShadow: "0 2px 8px rgba(0,0,0,0.07)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: `1px solid ${C.rowBorder}`, fontSize: 13, color: C.textMuted }}>
                    <span>Sous-total</span><span>{fmt(subtotalBase)}</span>
                  </div>
                  {margeBonus !== 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: `1px solid ${C.rowBorder}`, fontSize: 13, color: margeBonus > 0 ? "#16a34a" : "#dc2626", fontWeight: 600 }}>
                      <span>{bonusLabel(margeBonus)}</span><span>{margeBonus > 0 ? "+" : "−"}{fmt(Math.abs(bonusAmount))}</span>
                    </div>
                  )}
                  {[["TPS (5%)", tps], ["TVQ (9.975%)", tvq]].map(([label, val]) => (
                    <div key={label} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: `1px solid ${C.rowBorder}`, fontSize: 13, color: C.textMuted }}>
                      <span>{label}</span><span>{fmt(val)}</span>
                    </div>
                  ))}
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "14px 0 0", fontSize: 20, fontWeight: 700 }}>
                    <span style={{ color: C.text }}>TOTAL</span><span style={{ color: C.accent }}>{fmt(total)}</span>
                  </div>
                  {profitRow(false)}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 12, marginTop: 20, alignItems: "center", flexWrap: "wrap" }}>
              {/* Marge bonus buttons - visible app seulement */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 12px" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: C.textMuted, whiteSpace: "nowrap" }}>📈 Marge :</span>
                {[0, 5, 10, 15, 20].map(pct => bonusBtn(pct, true))}
                <span style={{ width: 1, alignSelf: "stretch", background: C.border, margin: "0 2px" }} />
                {[0, -5, -10, -15, -20].map(pct => bonusBtn(pct, true))}
              </div>
              <button onClick={() => setTab("catalog")} style={{ padding: "10px 20px", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>
                + Ajouter depuis catalogue
              </button>
              <button onClick={saveToWeeklyReport} disabled={invoiceItems.length === 0} style={{ padding: "10px 20px", background: invoiceItems.length === 0 ? C.inputBg : "#16a34a", border: "none", borderRadius: 6, color: invoiceItems.length === 0 ? C.textLight : "white", cursor: invoiceItems.length === 0 ? "not-allowed" : "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600 }}>
                📊 Ajouter au rapport semaine
              </button>
              <div style={{ flexBasis: "100%", maxWidth: 520 }}>{priceBanner()}</div>
              <div style={{ flexBasis: "100%", maxWidth: 520 }}><LinkToEvent C={C} events={listSchedule} value={invoiceEventId} onPick={linkInvoiceToEvent} /></div>
              <button onClick={handleSaveInvoice} disabled={invoiceItems.length === 0} style={{ padding: "10px 20px", background: invoiceItems.length === 0 ? C.inputBg : (invoiceSaved ? '#16a34a' : '#0f4c8a'), border: "none", borderRadius: 6, color: invoiceItems.length === 0 ? C.textLight : "white", cursor: invoiceItems.length === 0 ? "not-allowed" : "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700, transition: 'background 0.3s' }}>
                {invoiceSaved ? (invoiceEditId ? '✅ Liste mise à jour !' : '✅ Sauvegardé !') : (invoiceEditId ? '💾 Mettre à jour la liste' : '💾 Sauvegarder la facture')}
              </button>
              {invoiceEditId && <button onClick={saveAsNewCopy} style={{ padding: 10, background: 'transparent', border: `1px dashed ${C.border}`, borderRadius: 8, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12 }}>📄 Enregistrer comme nouvelle copie (ne pas modifier l'originale)</button>}
              {pdfBtn({ padding: '10px 20px', borderRadius: 6, fontSize: 13 })}
                {quoteBtn(true)}
              <button onClick={printInvoice} style={{ padding: "10px 24px", background: C.accent, border: "none", borderRadius: 6, color: "white", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700, boxShadow: "0 2px 6px rgba(26,107,181,0.3)" }}>
                🖨️ Imprimer / PDF
              </button>
              <button onClick={() => setShowShopping(true)} disabled={invoiceItems.length === 0} style={{ padding: "10px 20px", background: invoiceItems.length === 0 ? C.inputBg : "#0f766e", border: "none", borderRadius: 6, color: "white", cursor: invoiceItems.length === 0 ? "default" : "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: 700 }}>
                🛒 Liste d'achats
              </button>
              {invoiceItems.length > 0 && (
                <button onClick={() => { if (window.confirm('Effacer la liste actuelle et commencer une nouvelle facture?')) { setInvoiceItems([]); setClientName(''); setJobAddress(''); setJobDesc(''); setInvoiceNum('001'); setMargeBonus(0); setInvoiceSaved(false); setInvoiceEventId(''); setInvoiceEntryId(null); setInvoiceEditId(null); setPriceFrozen(false); setPriceNote(null); versionBaseRef.current = null; setTab('parse'); } }} style={{ padding: "10px 16px", background: "transparent", border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>
                  🗑️ Nouvelle facture
                </button>
              )}
              {saveStatus && <div style={{ fontSize: 13, fontWeight: 600, color: saveStatus.startsWith('✅') ? "#16a34a" : "#c0392b" }}>{saveStatus}</div>}
            </div>
          </div>
        )}

        {/* SCHEDULE TAB - desktop */}
        {tab === "schedule" && (() => {
          const totalDays = daysInMonth(calYear, calMonth);
          const offset    = firstWeekday(calYear, calMonth);
          const today     = new Date().toLocaleDateString('en-CA');
          const evsByDay  = {};
          listSchedule.forEach(e => { eventDays(e).forEach(d => { (evsByDay[d] = evsByDay[d] || []).push(e); }); });
            const { slotOf } = multiDaySlots(listSchedule);
          const dayEvs    = selectedDay ? (evsByDay[selectedDay]||[]) : [];
          return (
            <div style={{ display:'grid', gridTemplateColumns:'minmax(0,1fr) 360px', gap:24 }}>
              {/* Colonne gauche : calendrier */}
              <div>
                {/* Header mois */}
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
                  <button onClick={() => { let m=calMonth-1,y=calYear; if(m<0){m=11;y--;} setCalMonth(m);setCalYear(y);setSelectedDay(null); }} style={{ padding:'8px 16px', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:20, cursor:'pointer' }}>‹</button>
                  <div style={{ fontSize:20, fontWeight:700, color:C.text }}>{CAL_MONTHS[calMonth]} {calYear}</div>
                  <button onClick={() => { let m=calMonth+1,y=calYear; if(m>11){m=0;y++;} setCalMonth(m);setCalYear(y);setSelectedDay(null); }} style={{ padding:'8px 16px', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:20, cursor:'pointer' }}>›</button>
                </div>
                <TodayCard C={C} events={listSchedule} today={today} onOpen={openEventDay} onGoStock={() => setTab('stock')} />
                <MailCard C={C} />
                <OrderList C={C} />
                <ToInvoice C={C} events={listSchedule} today={today} history={liveHistory} products={{ ...PRODUCTS, ...customProducts }} onUpdate={updateScheduleEvent} onOpen={openEventDay} />
                <div style={{ display:'flex', gap:6, marginBottom:12 }}>
                  {[['grille','📅 Grille'],['liste','📋 Liste'],['journal','🕘 Journal']].map(([id,l]) => <button key={id} onClick={() => { setCalView(id); setSelectedDay(null); }} style={{ padding:'8px 16px', fontSize:13, fontFamily:'inherit', cursor:'pointer', borderRadius:8, border:`1px solid ${C.border}`, background: calView===id ? C.accent : C.inputBg, color: calView===id ? 'white' : C.text }}>{l}</button>)}
                </div>
                {calView==='journal' && <ScheduleLog C={C} events={listSchedule} onOpenEvent={openEventDay} />}
                {calView==='liste' && <AgendaList C={C} events={listSchedule} year={calYear} month={calMonth} today={today} onOpen={openEditEvent} />}
                {/* Grille */}
                <div style={{ display: calView!=='grille' ? 'none' : 'grid', gridTemplateColumns:'repeat(7,minmax(0,1fr))', gap:4 }}>
                  {CAL_DAYS.map(d => <div key={d} style={{ textAlign:'center', fontSize:12, fontWeight:700, color:C.textMuted, padding:'6px 0' }}>{d}</div>)}
                  {Array(offset).fill(null).map((_,i) => <div key={'e'+i}/>)}
                  {Array(totalDays).fill(null).map((_,i) => {
                    const day=i+1; const ds=dateStr(calYear,calMonth,day);
                    const evs=evsByDay[ds]||[]; const isToday=ds===today; const isSel=ds===selectedDay;
                    return (
                      <div key={ds} onClick={() => setSelectedDay(isSel?null:ds)} style={{ minHeight:72, background: isSel?C.accent: isToday?C.inputBg:'transparent', border:`1px solid ${isSel?C.accent:C.rowBorder}`, borderRadius:8, cursor:'pointer', padding:'6px', display:'flex', flexDirection:'column', gap:3, transition:'background .15s' }}>
                        <span style={{ fontSize:13, fontWeight:isToday?700:400, color:isSel?'white':isToday?C.accent:C.text }}>{day}</span>
                        {multiDayBars(evs, ds, (offset+i)%7, slotOf).map(b => b.ev ? <div key={b.ev.id} style={{ fontSize:11, fontWeight:600, color:'white', background:isSel?'rgba(255,255,255,.35)':evColor(b.ev,EV_COLORS,C.accent), height:17, lineHeight:'17px', marginLeft:b.prev?-11:0, marginRight:b.next?-11:0, borderRadius:`${b.prev?0:3}px ${b.next?0:3}px ${b.next?0:3}px ${b.prev?0:3}px`, padding:'0 5px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{b.prev ? '\u00a0' : alertMark(b.ev) + b.ev.title}</div> : <div key={'s'+b.slot} style={{ height:17 }}/>)}
                        {evs.filter(e => !isMultiDay(e)).slice(0,3).map(e => (
                          <div key={e.id} style={{ fontSize:11, fontWeight:600, color:'white', background:evColor(e,EV_COLORS,C.accent), opacity:e.status==='cancelled'?0.5:1, borderRadius:3, padding:'1px 5px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                            {e.time} {alertMark(e)}{e.title}
                          </div>
                        ))}
                        {evs.filter(e => !isMultiDay(e)).length>3 && <div style={{ fontSize:10, color:isSel?'rgba(255,255,255,.7)':C.textMuted }}>+{evs.filter(e => !isMultiDay(e)).length-3} autres</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
              {/* Colonne droite : détails + formulaire */}
              <div>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 }}>
                  <div style={{ fontSize:14, fontWeight:700, color:C.text }}>{selectedDay ? selectedDay : 'Sélectionnez un jour'}</div>
                  <div style={{ display:'flex', gap:6, alignItems:'center' }}>
                    {scheduleSync==='sync'&&<span style={{fontSize:11,color:C.textMuted}}>⟳</span>}
                    {scheduleSync==='ok'&&<span style={{fontSize:11,color:'#16a34a'}}>✓</span>}
                    {scheduleSync==='offline'&&<span style={{fontSize:11,color:'#c0392b'}}>📵</span>}
                    <button onClick={syncSchedule} style={{ padding:'4px 8px', background:C.card, border:`1px solid ${C.border}`, borderRadius:6, color:C.textMuted, cursor:'pointer', fontSize:11 }}>🔄</button>
                  </div>
                </div>
                <PushToggle C={C} />
                <button onClick={() => openNewEvent(selectedDay||today)} style={{ width:'100%', padding:'10px 0', background:C.accent, border:'none', borderRadius:8, color:'white', fontWeight:700, fontSize:13, cursor:'pointer', marginBottom:14, fontFamily:'inherit' }}>
                  + Nouveau rendez-vous{selectedDay ? ` — ${selectedDay}` : ''}
                </button>
                {calView==='journal' ? null : selectedDay ? (
                  dayEvs.length===0 ? (
                    <div style={{ textAlign:'center', color:C.textMuted, fontSize:13, padding:'24px 0' }}>Aucun rendez-vous ce jour</div>
                  ) : dayEvs.map(ev => (
                    <div key={ev.id} style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:10, padding:14, marginBottom:10, borderLeft:`4px solid ${evColor(ev,EV_COLORS,C.accent)}` }}>
                      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
                        <div style={{ fontWeight:700, fontSize:14, color:C.text }}>{ev.title}</div>
                        {typeOf(ev) && <span style={{ fontSize:11, fontWeight:700, color:'white', background:typeOf(ev).color, borderRadius:4, padding:'2px 8px', marginRight:6 }}>{typeOf(ev).label}</span>}<span style={{ fontSize:11, fontWeight:700, color:'white', background:EV_COLORS[ev.status]||C.accent, borderRadius:4, padding:'2px 8px' }}>{EV_LABELS[ev.status]||ev.status}</span>
                      </div>
                      {ev.clientName && <div style={{ fontSize:12, color:C.textMuted }}>👤 {ev.clientName}</div>}
                      {ev.clientPhone && <div style={{ fontSize:12, color:C.textMuted }}>📞 {ev.clientPhone}</div>}
                      {ev.clientEmail && <div style={{ fontSize:12, color:C.textMuted }}>✉️ {ev.clientEmail}</div>}
                      {ev.address && <div style={{ fontSize:12, color:C.textMuted }}>📍 {ev.address}</div>}
                      <div style={{ fontSize:12, color:C.textMuted }}>🕐 {ev.time ? ev.time : 'Toute la journée'}{ev.time && ev.duration ? ` (${ev.duration}h)` : ''}</div>
                      {isMultiDay(ev) && <div style={{ fontSize:12, color:C.accent, fontWeight:700, marginTop:4 }}>📆 Chantier de plusieurs jours : {ev.date} → {ev.endDate}{selectedDay ? ' (' + dayLabel(ev, selectedDay) + ')' : ''}</div>}
                          {ev.notes && <div style={{ fontSize:12, color:C.textMuted, marginTop:4, fontStyle:'italic', overflowWrap:'anywhere' }}>{ev.notes}</div>}
                      <EventExtras ev={ev} C={C} />
                      <MatAlerts ev={ev} C={C} onUpdate={(f) => updateScheduleEvent(ev.id, f)} /><TimeClock ev={ev} C={C} onUpdate={(f) => updateScheduleEvent(ev.id, f)} onLeave={leaveSite} />
<JobCosts ev={ev} C={C} history={liveHistory} onOpenList={(entry) => openListFromEvent(entry, ev)} onDeleteList={deleteListFromEvent} /><button onClick={(e) => { e.stopPropagation(); newListForEvent(ev); }} style={{ marginTop: 6, padding: '8px 10px', borderRadius: 8, border: `1px dashed ${C.border}`, background: 'transparent', color: C.textMuted, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}>➕ Nouvelle liste de matériel</button>
                      {ev.signature && <div style={{ fontSize:11, color:'#16a34a', marginTop:4 }}>✅ Entente signée le {ev.signedAt ? new Date(ev.signedAt).toLocaleDateString('fr-CA') : ''}</div>}
                      <div style={{ display:'flex', gap:6, marginTop:10, flexWrap:'wrap' }}>
                        <button onClick={() => openEditEvent(ev)} style={{ flex:1, padding:'7px 0', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:6, color:C.text, fontSize:12, cursor:'pointer', fontFamily:'inherit' }}>✏️ Modifier</button>
                        {ev.needsSignature && !ev.signature && <button onClick={() => setSigState({ eventId:ev.id })} style={{ flex:1, padding:'7px 0', background:'#d97706', border:'none', borderRadius:6, color:'white', fontSize:12, fontWeight:700, cursor:'pointer', fontFamily:'inherit' }}>✍️ Signature</button>}
                        {ev.signature && <button onClick={() => setSigState({ eventId:ev.id, viewOnly:true, sigData:ev.signature })} style={{ flex:1, padding:'7px 0', background:'#16a34a', border:'none', borderRadius:6, color:'white', fontSize:12, cursor:'pointer', fontFamily:'inherit' }}>✅ Signé</button>}
                        {ev.clientEmail && (
                          <button
                            onClick={() => sendEventReminder(ev, 'reminder')}
                            disabled={reminderSending[ev.id+'_reminder']==='sending'}
                            style={{ flex:1, minWidth:70, padding:'7px 0', background: reminderSending[ev.id+'_reminder']==='ok'?'#16a34a': reminderSending[ev.id+'_reminder']==='err'?'#c0392b':'#0c2240', border:'none', borderRadius:6, color:'white', fontSize:11, cursor:'pointer', fontFamily:'inherit', opacity: reminderSending[ev.id+'_reminder']==='sending'?0.7:1 }}
                          >{reminderSending[ev.id+'_reminder']==='sending'?'⏳':reminderSending[ev.id+'_reminder']==='ok'?'✅':reminderSending[ev.id+'_reminder']==='err'?'❌':'📧 Rappel'}</button>
                        )}
                        {ev.clientEmail && (
                          <button
                            onClick={() => sendEventReminder(ev, 'confirmation')}
                            disabled={reminderSending[ev.id+'_confirmation']==='sending'}
                            style={{ flex:1, minWidth:80, padding:'7px 0', background: reminderSending[ev.id+'_confirmation']==='ok'?'#16a34a': reminderSending[ev.id+'_confirmation']==='err'?'#c0392b':'#1a6bb5', border:'none', borderRadius:6, color:'white', fontSize:11, cursor:'pointer', fontFamily:'inherit', opacity: reminderSending[ev.id+'_confirmation']==='sending'?0.7:1 }}
                          >{reminderSending[ev.id+'_confirmation']==='sending'?'⏳':reminderSending[ev.id+'_confirmation']==='ok'?'✅':reminderSending[ev.id+'_confirmation']==='err'?'❌':'✅ Confirmer'}</button>
                        )}
                        <button onClick={()=>sendAgreement(ev)} style={{padding:'6px 10px',background:agreementMap[ev.id]?'#546e7a':'#0d47a1',border:'none',borderRadius:8,color:'white',fontSize:12,cursor:'pointer',fontWeight:700,marginLeft:4}}>{agreementMap[ev.id]?'Renvoyer ↺':'Entente'}</button>
                        {agreementMap[ev.id] && agreementMap[ev.id].status !== 'signed' && (<span title="Cliquer pour actualiser" style={{display:'inline-flex',alignItems:'center',fontSize:11,padding:'3px 9px',borderRadius:10,background:'#fff3cd',color:'#92400e',fontWeight:700,marginLeft:4,border:'1px solid #fbbf24',cursor:'pointer'}} onClick={()=>checkAgreementStatus(ev.id)}>En attente</span>)}
                        {agreementMap[ev.id] && agreementMap[ev.id].status === 'signed' && (<span style={{display:'inline-flex',alignItems:'center',fontSize:11,padding:'3px 9px',borderRadius:10,background:'#d1fae5',color:'#065f46',fontWeight:700,marginLeft:4,border:'1px solid #34d399'}}>{'\u2713 Sign\u00e9'}</span>)}
                        <button onClick={() => { if(window.confirm('Supprimer?')) deleteScheduleEvent(ev.id); }} style={{ padding:'7px 10px', background:'transparent', border:`1px solid #c0392b`, borderRadius:6, color:'#c0392b', fontSize:12, cursor:'pointer', fontFamily:'inherit' }}>🗑️</button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div>
                    <div style={{ fontSize:11, fontWeight:700, color:C.textMuted, textTransform:'uppercase', letterSpacing:1, marginBottom:8 }}>Prochains rendez-vous</div>
                    {listSchedule.filter(e => (e.endDate || e.date) >= today && e.status !== 'cancelled').slice(0,8).map(ev => (
                      <div key={ev.id} onClick={() => { setCalYear(parseInt(ev.date.slice(0,4))); setCalMonth(parseInt(ev.date.slice(5,7))-1); setSelectedDay(ev.date); }} style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:8, padding:'8px 12px', marginBottom:8, cursor:'pointer', borderLeft:`4px solid ${evColor(ev,EV_COLORS,C.accent)}` }}>
                        <div style={{ fontWeight:700, fontSize:13, color:C.text }}>{ev.title}</div>
                        <div style={{ fontSize:12, color:C.textMuted }}>{ev.date}{isMultiDay(ev) ? ' → ' + ev.endDate : ''}{ev.time ? ' à ' + ev.time : ' · toute la journée'}{ev.clientName ? ` — ${ev.clientName}` : ''}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* HISTORY TAB */}
        {showShopping && <ShoppingList C={C} items={invoiceItems} title={[clientName, jobDesc].filter(Boolean).join(' — ')} onClose={() => setShowShopping(false)} />}
          {tab === "achats" && <React.Suspense fallback={<div style={{ padding: 24, color: C.textMuted }}>Chargement…</div>}><Achats C={C} isMobile={false} catalog={{ ...PRODUCTS, ...customProducts }} onUpdateCost={updateProductCost} onCreateProduct={createProductFromSupplier} categories={Object.keys(CAT_COLORS)} events={listSchedule} /></React.Suspense>}
          {tab === "stock" && <React.Suspense fallback={<div style={{ padding: 24, color: C.textMuted }}>Chargement…</div>}><Stock C={C} catalog={{ ...PRODUCTS, ...customProducts }} /></React.Suspense>}
          {tab === "finances" && <React.Suspense fallback={<div style={{ padding: 24, color: C.textMuted }}>Chargement…</div>}><Finances C={C} isMobile={false} /></React.Suspense>}
        {tab === "history" && (
          <div>
            {emptyCleanBtn()}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: C.text }}>
                🕐 Listes sauvegardées ({listHistory.length})
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {historySync === 'sync' && <div style={{ fontSize: 12, color: C.textMuted }}>⟳ Synchronisation…</div>}
                {historySync === 'ok' && <div style={{ fontSize: 12, color: '#16a34a' }}>✓ Synchronisé avec tous les appareils</div>}
                {historySync === 'offline' && <div style={{ fontSize: 12, color: '#c0392b' }}>📵 Hors-ligne — local seulement</div>}
                <button onClick={() => syncHistory()} disabled={historySync === 'sync'} style={{ padding: '6px 12px', background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, opacity: historySync === 'sync' ? 0.5 : 1 }}>🔄 Rafraîchir</button>
              </div>
            </div>
            {listHistory.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 20px', color: C.textLight, fontSize: 14 }}>
                Aucune liste sauvegardée pour l'instant. Analysez une liste pour commencer.
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 14 }}>
                {listHistory.map(entry => {
                  const d = new Date(entry.savedAt);
                  const dateStr = d.toLocaleDateString('fr-CA', { weekday: 'short', month: 'short', day: 'numeric' });
                  const timeStr = d.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
                  const isEditing = editingHistoryId === entry.id;
                  return (
                    <div key={entry.id} style={{ background: C.card, border: `1px solid ${isEditing ? C.accent : C.border}`, borderRadius: 10, padding: 18, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
                      {isEditing ? (
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: C.accent, marginBottom: 12 }}>✏️ Modifier les infos client</div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 120px', gap: 10, marginBottom: 12 }}>
                            {[['Client / Société', 'clientName'], ['Description du travail', 'jobDesc'], ['Facture #', 'invoiceNum']].map(([label, key]) => (
                              <div key={key}>
                                <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 4 }}>{label}</div>
                                <input
                                  value={editHistoryForm[key]}
                                  onChange={e => setEditHistoryForm(f => ({ ...f, [key]: e.target.value }))}
                                  style={{ width: '100%', boxSizing: 'border-box', background: C.bg, border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 10px', color: C.text, fontFamily: 'inherit', fontSize: 13, outline: 'none' }}
                                />
                              </div>
                            ))}
                          </div>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={() => updateHistoryEntry(entry.id, editHistoryForm)} style={{ padding: "8px 18px", background: C.accent, border: "none", borderRadius: 6, color: "white", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700 }}>
                              ✓ Sauvegarder
                            </button>
                            <button onClick={() => setEditingHistoryId(null)} style={{ padding: "8px 14px", background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>
                              Annuler
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                            <div>
                              <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{histLabel(entry)}</div>
                              {entry.jobDesc && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>{entry.jobDesc}</div>}
                              {entry.invoiceNum && <div style={{ fontSize: 11, color: C.textLight, marginTop: 2 }}>Facture #{entry.invoiceNum}</div>}
                              <div style={{ fontSize: 11, color: C.textLight, marginTop: 4 }}>{dateStr} à {timeStr} · {entry.items.length} articles</div>
                            </div>
                            <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: 12 }}>
                              <div style={{ fontSize: 16, fontWeight: 700, color: C.accent }}>{new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(entry.total)}</div>
                              <div style={{ fontSize: 10, color: C.textLight }}>taxes incl.</div>
                            </div>
                          </div>
                          <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 12, lineHeight: 1.7, borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
                            {entry.items.slice(0, 4).map(i => `${i.qty}× ${i.product.name}`).join(' · ')}
                            {entry.items.length > 4 && ` · +${entry.items.length - 4} autres`}
                          </div>
                          <div style={{ marginBottom: 10 }}>
                            <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 3 }}>🔗 Chantier du calendrier</div>
                            <EventSelect C={C} events={listSchedule} value={entry.eventId} onChange={(v) => { updateHistoryEntry(entry.id, { eventId: v }); refreshJobCosts(); }} style={{ width: '100%', boxSizing: 'border-box', background: C.bg, border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 10px', color: C.text, fontFamily: 'inherit', fontSize: 13 }} />
                          </div>
                          {(() => { const ch = chainOf(listHistory, entry); if (ch.length < 2) return null; const head = ch[ch.length - 1]; return <div style={{ marginBottom: 8, fontSize: 12, fontWeight: 700, color: head.id === entry.id ? '#7c3aed' : C.textMuted }}>{head.id === entry.id ? `🔖 V${verOf(entry)}: version à jour` : `🔖 V${verOf(entry)}: ancienne version, remplacée par V${verOf(head)} (jamais modifiée)`}</div>; })()}
                            <StockDeduct C={C} entry={entry} history={listHistory} moves={stockMoves} onChanged={loadStockMoves} />
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={() => loadFromHistory(entry)} style={{ flex: 1, padding: "8px 14px", background: C.accent, border: "none", borderRadius: 6, color: "white", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700 }}>
                              ↩ Charger cette liste
                            </button>
                            {pdfHistBtn(entry, { padding: '8px 12px', borderRadius: 6, fontSize: 13 })}
                            <button onClick={() => { setEditingHistoryId(entry.id); setEditHistoryForm({ clientName: entry.clientName || '', jobDesc: entry.jobDesc || '', invoiceNum: entry.invoiceNum || '' }); }} style={{ padding: "8px 12px", background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>
                              ✏️ Modifier
                            </button>
                            <button onClick={() => deleteFromHistory(entry.id)} style={{ padding: "8px 12px", background: "#fdecea", border: "1px solid #f5c6c6", borderRadius: 6, color: "#c0392b", cursor: "pointer", fontFamily: "inherit", fontSize: 12 }}>
                              ✕
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* CATALOG TAB */}
        {tab === "catalog" && gapOnly && <GapPage C={C} products={allProducts} index={supplierIndex} onUpdateCost={updateProductCost} onCreateProduct={createProductFromSupplier} categories={Object.keys(CAT_COLORS)} onBack={() => setGapOnly(false)} />}
        {tab === "catalog" && !gapOnly && (
          <div>
            <GapBanner C={C} lowCount={gapLowCount} highCount={gapHighCount} gapOnly={gapOnly} onToggle={() => setGapOnly(g => !g)} />
            {catToggle()}
            {catSection === 'fournisseurs' ? (<><SharedSearch C={C} value={searchTerm} onChange={setSearchTerm} />{fournCat()}</>) : (<>
            {/* Search + filters + add button */}
            <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
              <input
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Rechercher par nom ou code..."
                style={{
                  flex: 1, minWidth: 200, background: C.card, border: `1px solid ${C.border}`,
                  borderRadius: 6, padding: "9px 14px", color: C.text,
                  fontFamily: "inherit", fontSize: 13, outline: "none",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.05)"
                }}
              />
              {cats.map(cat => (
                <button key={cat} onClick={() => setSelectedCat(cat)} style={{
                  padding: "8px 14px", background: selectedCat === cat ? (CAT_COLORS[cat] || C.accent) : C.card,
                  border: `1px solid ${selectedCat === cat ? (CAT_COLORS[cat] || C.accent) : C.border}`,
                  borderRadius: 6, color: selectedCat === cat ? "white" : C.textMuted,
                  cursor: "pointer", fontSize: 12, fontFamily: "inherit", fontWeight: selectedCat === cat ? 600 : 400
                }}>{cat}</button>
              ))}
              <button onClick={() => { setShowAddForm(p => !p); setAddError(''); }} style={{
                padding: "8px 16px", background: showAddForm ? C.accent : C.card,
                border: `1px solid ${showAddForm ? C.accent : C.border}`,
                borderRadius: 6, color: showAddForm ? "white" : C.accent,
                cursor: "pointer", fontSize: 13, fontFamily: "inherit", fontWeight: 600
              }}>+ Nouveau produit</button>
            <button onClick={() => setShowNewCatForm(true)} style={{ padding: "8px 16px", background: "transparent", border: `1px solid ${C.accent}`, borderRadius: 6, color: C.accent, cursor: "pointer", fontFamily: "inherit", fontWeight: 600, fontSize: 13 }}>🏷️ Nouvelle catégorie</button>
            </div>

            {/* Add product form */}
            {showAddForm && (
              <div style={{ background: C.card, border: `2px solid ${C.accent}`, borderRadius: 10, padding: 20, marginBottom: 20, boxShadow: "0 2px 12px rgba(0,0,0,0.1)" }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: C.accent, marginBottom: 16 }}>➕ Ajouter un nouveau produit</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
                  {[
                    ["Code", "code", "ex: 5001"],
                    ["Nom", "name", "ex: Coude 90 spécial"],
                    ["Dimension", "dim", "ex: 2 pouces"],
                  ].map(([label, field, placeholder]) => (
                    <div key={field}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: C.textMuted, marginBottom: 5, textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</div>
                      <input
                        value={newProduct[field]}
                        onChange={e => setNewProduct(p => ({ ...p, [field]: e.target.value }))}
                        placeholder={placeholder}
                        style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 6, padding: "8px 10px", color: C.text, fontFamily: "inherit", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                      />
                    </div>
                  ))}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: C.textMuted, marginBottom: 5, textTransform: "uppercase", letterSpacing: 0.5 }}>Catégorie</div>
                    <select
                      value={newProduct.category}
                      onChange={e => setNewProduct(p => ({ ...p, category: e.target.value }))}
                      style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 6, padding: "8px 10px", color: C.text, fontFamily: "inherit", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    >
                      {["ROUGH ABS", "ROUGH PEX", "FOND DE TERRE", "FINITION"].map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: C.textMuted, marginBottom: 5, textTransform: "uppercase", letterSpacing: 0.5 }}>Coût ($)</div>
                    <input
                      type="number"
                      value={newProduct.cost}
                      onChange={e => setNewProduct(p => ({ ...p, cost: e.target.value }))}
                      placeholder="ex: 12.50"
                      style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 6, padding: "8px 10px", color: C.text, fontFamily: "inherit", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    />
                  </div>
                </div>
                {newProduct.cost && parseFloat(newProduct.cost) > 0 && (
                  <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 10 }}>
                    Prix de vente calculé: <strong style={{ color: C.accent }}>
                      {fmt(getSellPrice(parseFloat(newProduct.cost), newProduct.category, null, ringOf(newProduct)))}
                    </strong> (marge {Math.round((categoryMargins[newProduct.category] ?? DEFAULT_MARGINS[newProduct.category]) * 100)}%)
                  </div>
                )}
                {addError && <div style={{ color: "#c0392b", fontSize: 12, marginBottom: 10, background: "#fdecea", padding: "6px 10px", borderRadius: 5 }}>{addError}</div>}
                <div style={{ display: "flex", gap: 10 }}>
                  <button onClick={saveCustomProduct} style={{ padding: "9px 20px", background: C.accent, border: "none", borderRadius: 6, color: "white", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700 }}>
                    ✓ Sauvegarder
                  </button>
                  <button onClick={() => { setShowAddForm(false); setAddError(''); }} style={{ padding: "9px 16px", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>
                    Annuler
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ fontSize: 12, color: C.textLight }}>{filtered.length} produits{Object.keys(customProducts).length > 0 && ` (dont ${Object.keys(customProducts).length} personnalisés)`}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {catalogSync === 'sync' && <div style={{ fontSize: 12, color: C.textMuted }}>⟳ Sync catalogue…</div>}
                {catalogSync === 'ok' && <div style={{ fontSize: 12, color: '#16a34a' }}>✓ Catalogue synchronisé</div>}
                {catalogSync === 'offline' && <div style={{ fontSize: 12, color: '#c0392b' }}>📵 Hors-ligne</div>}
                <button onClick={() => syncCatalog()} disabled={catalogSync === 'sync'} style={{ padding: '6px 12px', background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, opacity: catalogSync === 'sync' ? 0.5 : 1 }}>🔄 Rafraîchir</button>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 12, alignItems: "stretch" }}>
                            {selectedItems.size > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "#0f2a4a", borderRadius: 8, marginBottom: 12, border: "1px solid #3b82f6", gridColumn: "1 / -1" }}>
                  <span style={{ color: "#93c5fd", fontSize: 13, fontWeight: 700, flex: 1 }}>{selectedItems.size} sélectionné{selectedItems.size > 1 ? "s" : ""}</span>
                  <select value={bulkCat} onChange={e => setBulkCat(e.target.value)} style={{ padding: "6px 10px", background: "#0f172a", border: "1px solid #334155", borderRadius: 6, color: "#f1f5f9", fontSize: 13, minWidth: 160 }}>
                    <option value="">Catégorie...</option>
                    {[...Object.keys(CAT_COLORS), ...customCategories.map(cc => cc.name)].map(cat => <option key={cat} value={cat}>{cat}</option>)}
                  </select>
                  <button onClick={() => { if (!bulkCat) return; const upd = { ...categoryOverrides }; selectedItems.forEach(code => { upd[code] = bulkCat; }); setCategoryOverrides(upd); localStorage.setItem("catOverrides", JSON.stringify(upd)); setSelectedItems(new Set()); setBulkCat(""); }} style={{ padding: "6px 18px", background: "#3b82f6", border: "none", borderRadius: 6, color: "white", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Appliquer</button>
                  <button onClick={() => { setSelectedItems(new Set()); setBulkCat(""); }} style={{ padding: "6px 10px", background: "transparent", border: "1px solid #475569", borderRadius: 6, color: "#94a3b8", fontSize: 12, cursor: "pointer" }}>✕</button>
                </div>
              )}
{filtered.map(p => {
                const isCustom = !!customProducts[String(p.code)];
                const isEditing = editingCode === String(p.code);

                if (isEditing) return (
                  <div key={p.code} style={{ background: C.card, border: `2px solid ${C.accent}`, borderRadius: 8, padding: "14px", boxShadow: "0 2px 8px rgba(0,0,0,0.1)" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: C.accent, marginBottom: 10 }}>✏️ MODIFIER #{p.code}</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {[["Nom", "name", "text"], ["Dimension", "dim", "text"], ["Coût ($)", "cost", "number"]].map(([label, field, type]) => (
                        <div key={field}>
                          <div style={{ fontSize: 10, color: C.textMuted, marginBottom: 3, fontWeight: 600 }}>{label}</div>
                          <input type={type} value={editForm[field]} onChange={e => setEditForm(f => ({ ...f, [field]: e.target.value }))}
                            style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 5, padding: "6px 8px", color: C.text, fontFamily: "inherit", fontSize: 12, outline: "none", boxSizing: "border-box" }} />
                        </div>
                      ))}
                      <div>
                        <div style={{ fontSize: 10, color: C.textMuted, marginBottom: 3, fontWeight: 600 }}>Catégorie</div>
                        <select value={editForm.category} onChange={e => setEditForm(f => ({ ...f, category: e.target.value }))}
                          style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 5, padding: "6px 8px", color: C.text, fontFamily: "inherit", fontSize: 12, outline: "none" }}>
                          {["ROUGH ABS", "ROUGH PEX", "FOND DE TERRE", "FINITION"].map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <div>
                        <div style={{ fontSize: 10, color: C.textMuted, marginBottom: 3, fontWeight: 600 }}>
                          Marge individuelle (%) — <span style={{ fontWeight: 400 }}>laisser vide pour utiliser la marge de la catégorie ({Math.round((categoryMargins[editForm.category] ?? DEFAULT_MARGINS[editForm.category]) * 100)}%)</span>
                        </div>
                        <input type="number" min="1" max="60" placeholder={`${Math.round((categoryMargins[editForm.category] ?? DEFAULT_MARGINS[editForm.category]) * 100)} (catégorie)`}
                          value={editForm.overrideMargin ?? ''}
                          onChange={e => setEditForm(f => ({ ...f, overrideMargin: e.target.value === '' ? null : e.target.value }))}
                          style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.accent}`, borderRadius: 5, padding: "6px 8px", color: C.text, fontFamily: "inherit", fontSize: 12, outline: "none", boxSizing: "border-box" }} />
                      </div>
                      {editForm.cost && parseFloat(editForm.cost) > 0 && (() => {
                        const overrideMargin = editForm.overrideMargin ? parseFloat(editForm.overrideMargin) / 100 : null;
                        const effectiveMargin = overrideMargin ?? (categoryMargins[editForm.category] ?? DEFAULT_MARGINS[editForm.category]);
                        const sellPrice = getSellPrice(parseFloat(editForm.cost), editForm.category, overrideMargin, ringOf({ ...(PRODUCTS[editingCode] || {}), ...(customProducts[editingCode] || {}), ...editForm }));
                        return (
                          <div style={{ fontSize: 11, color: C.textMuted, background: C.inputBg, padding: "6px 10px", borderRadius: 5 }}>
                            Prix vente: <strong style={{ color: C.accent }}>{fmt(sellPrice)}</strong>
                            <span style={{ marginLeft: 8 }}>marge: <strong style={{ color: overrideMargin ? "#e67e22" : C.textMuted }}>{Math.round(effectiveMargin * 100)}%{overrideMargin ? " (individuelle)" : " (catégorie)"}</strong></span>
                          </div>
                        );
                      })()}
                      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                        <button onClick={() => saveEdit(String(p.code))} style={{ flex: 1, padding: "7px", background: C.accent, border: "none", borderRadius: 5, color: "white", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700 }}>✓ Sauver</button>
                        <button onClick={() => setEditingCode(null)} style={{ flex: 1, padding: "7px", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 5, color: C.textMuted, cursor: "pointer", fontFamily: "inherit", fontSize: 12 }}>Annuler</button>
                      </div>
                    </div>
                  </div>
                );

                return (
                  <div key={p.code} style={{
                    background: C.card, border: `1px solid ${isCustom ? C.accent : C.border}`, borderRadius: 8,
                    padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8, position: "relative", minWidth: 0,
                    boxShadow: "0 1px 3px rgba(0,0,0,0.05)"
                  }}>
                    <div style={{ minWidth: 0, paddingRight: 78, display: "flex", gap: 8, alignItems: "flex-start" }}>
                      <div onClick={() => openProductSheet(p.code)} role="button" aria-label="Voir la fiche" style={{ cursor: "pointer", flexShrink: 0 }}><ProdIcon name={p.name} category={p.category} dim={p.dim} size={40} /></div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                      <div onClick={() => openProductSheet(p.code)} style={{ fontSize: 13, fontWeight: 500, marginBottom: 3, color: C.text, cursor: "pointer" }}>
                        {p.name}
                        {isCustom && <span style={{ fontSize: 9, background: C.accent, color: "white", borderRadius: 3, padding: "1px 5px", marginLeft: 6, fontWeight: 700 }}>CUSTOM</span>}
                      </div>
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11, color: C.textLight }}>#{p.code}</span>
                        <span style={{ fontSize: 11, color: C.textLight }}>{p.dim}</span>
                        <div style={{ marginTop: 4, position: 'relative', display: 'inline-block' }}>
                  <span onClick={() => setEditingCategoryFor(editingCategoryFor === p.code ? null : p.code)}
                    style={{ cursor: 'pointer', fontSize: 10, padding: '3px 10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.3)',
                      background: (CAT_COLORS[categoryOverrides[p.code] || p.category] || C.accent) + '22',
                      color: CAT_COLORS[categoryOverrides[p.code] || p.category] || C.accent, fontWeight: 600 }}>
                    {categoryOverrides[p.code] || p.category}
                  </span>
                  {editingCategoryFor === p.code && (
                    <div style={{ position: 'fixed', zIndex: 300, background: '#1e293b', border: '1px solid #334155',
                      borderRadius: 10, padding: 8, boxShadow: '0 8px 24px rgba(0,0,0,0.4)', minWidth: 210, maxHeight: '60vh', overflowY: 'auto' }}>
                      <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 6, padding: '0 4px' }}>Choisir une catégorie</div>
                      {[...Object.keys(CAT_COLORS), ...customCategories.map(cc => cc.name)].map(cat => (
                        <div key={cat} onClick={(e) => { e.stopPropagation(); const upd = { ...categoryOverrides, [p.code]: cat };
                          setCategoryOverrides(upd); localStorage.setItem('catOverrides', JSON.stringify(upd));
                          setEditingCategoryFor(null); }}
                          style={{ cursor: 'pointer', padding: '5px 10px', borderRadius: 6, fontSize: 12, fontWeight: 600,
                            color: CAT_COLORS[cat] || (customCategories.find(cc => cc.name === cat) || {}).color || '#7c3aed' }}>
                          {cat}
                        </div>
                      ))}
                      <div onClick={(e) => { e.stopPropagation(); setShowNewCatForm(true); setEditingCategoryFor(null); }}
                        style={{ cursor: 'pointer', padding: '5px 10px', fontSize: 11, color: '#94a3b8',
                          borderTop: '1px solid #334155', marginTop: 4 }}>
                        + Nouvelle catégorie...
                      </div>
                    </div>
                  )}
                </div>
                      </div>
                      </div>
                    </div>
                    <div style={{ position: "absolute", top: 12, right: 14, textAlign: "right" }}>
                      <div style={{ fontSize: 15, fontWeight: 700, color: C.accent, marginBottom: 2 }}>{fmt(p.sell)}</div>
                      <div style={{ fontSize: 10, color: C.textLight }}>coût: {fmt(p.cost)}</div>
                    </div>
                    <SupplierRefs C={C} product={p} index={supplierIndex} onUpdateCost={updateProductCost} />
                    <div style={{ minWidth: 0, marginTop: "auto" }}>
                      <div style={{ display: "flex", gap: 6, alignItems: "stretch" }}>
                        <button onClick={() => startEdit(p)} style={{ padding: "4px 8px", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 5, color: C.textMuted, cursor: "pointer", fontFamily: "inherit", fontSize: 11 }}>✏️</button>
                        {isCustom && (
                          <button onClick={() => deleteCustomProduct(String(p.code))} style={{ padding: "4px 8px", background: "#fdecea", border: "1px solid #f5c6c6", borderRadius: 5, color: "#c0392b", cursor: "pointer", fontFamily: "inherit", fontSize: 11 }}>✕</button>
                        )}
                        <input type="number" min="1" inputMode="numeric" value={catQtyMap[p.code] ?? 1} onFocus={e=>e.target.select()} onChange={e=>{const v=e.target.value;setCatQtyMap(prev=>({...prev,[p.code]:v}));}} onBlur={e=>{if(!(parseInt(e.target.value)>0))setCatQtyMap(prev=>{const n={...prev};delete n[p.code];return n;});}} style={{width:42,padding:'3px 2px',borderRadius:4,border:`1px solid ${C.border}`,background:C.inputBg,color:C.text,fontSize:11,textAlign:'center',fontFamily:'inherit'}}/>
                        <button onClick={()=>{addProduct(p.code,Math.max(1,parseInt(catQtyMap[p.code])||1));setCatQtyMap(prev=>{const n={...prev};delete n[p.code];return n;});setTab("invoice");}} style={{padding:"5px 10px",background:C.accent,border:"none",borderRadius:5,color:"white",cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:600,flex:1,whiteSpace:"nowrap"}}>+ Ajouter</button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {supGroup()}
            </>)}
          </div>
        )}

        {/* MARGINS TAB */}
        {tab === "margins" && (() => {
          const cats = Object.keys(CAT_COLORS); // toutes les catégories
          return (
            <div style={{ maxWidth: 700 }}>
              <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.5, color: C.accent, marginBottom: 20, textTransform: "uppercase" }}>Configuration des marges de profit</div>

              {/* Category margins */}
              <div style={{ background: C.card, borderRadius: 10, border: `1px solid ${C.border}`, padding: 24, marginBottom: 20, boxShadow: "0 2px 8px rgba(0,0,0,0.07)" }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 4 }}>Marges par catégorie</div>
                <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 20 }}>Ces marges s'appliquent à tous les produits de la catégorie, sauf si une marge individuelle est définie.</div>
                {marginTools()}
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {cats.map(cat => {
                    const current = categoryMargins[cat] ?? DEFAULT_MARGINS[cat];
                    return (
                      <div key={cat} style={{ display: "grid", gridTemplateColumns: "180px 1fr 80px 100px", gap: 12, alignItems: "center" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ width: 10, height: 10, borderRadius: "50%", background: CAT_COLORS[cat], display: "inline-block" }} />
                          <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{cat}</span>
                        </div>
                        <input
                          type="range" min="1" max="60" value={Math.round(current * 100)}
                          onChange={e => saveCategoryMargins({ ...categoryMargins, [cat]: parseFloat(e.target.value) / 100 })}
                          style={{ accentColor: CAT_COLORS[cat], cursor: "pointer" }}
                        />
                        <div style={{ textAlign: "center" }}>
                          <input
                            type="number" min="1" max="60" value={Math.round(current * 100)}
                            onChange={e => {
                              const v = Math.min(60, Math.max(1, parseInt(e.target.value) || 1));
                              saveCategoryMargins({ ...categoryMargins, [cat]: v / 100 });
                            }}
                            style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 5, padding: "5px 8px", color: C.text, fontFamily: "inherit", fontSize: 13, textAlign: "center", outline: "none" }}
                          />
                        </div>
                        <div style={{ fontSize: 11, color: C.textMuted, textAlign: "center" }}>
                          % marge <span style={{ color: CAT_COLORS[cat], fontWeight: 700 }}>{Math.round(current * 100)}%</span><div>= coût + {Math.round((1 / (1 - current) - 1) * 100)} %</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ marginTop: 16, padding: "10px 14px", background: C.inputBg, borderRadius: 6, border: `1px solid ${C.border}`, fontSize: 12, color: C.textMuted }}>
                  ℹ️ La marge est calculée sur le prix de vente: <code style={{ background: C.card, padding: "1px 5px", borderRadius: 3 }}>prix vente = coût ÷ (1 − marge)</code>. Une marge de 30% sur un item de 10$ donne 14.29$.
                </div>
              </div>

              {/* Individual overrides */}
              <div style={{ background: C.card, borderRadius: 10, border: `1px solid ${C.border}`, padding: 24, boxShadow: "0 2px 8px rgba(0,0,0,0.07)" }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 4 }}>Marges individuelles</div>
                <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 16 }}>
                  Pour modifier la marge d'un produit spécifique, cliquez ✏️ sur le produit dans le <button onClick={() => setTab("catalog")} style={{ background: "none", border: "none", color: C.accent, cursor: "pointer", fontFamily: "inherit", fontSize: 12, padding: 0, fontWeight: 600 }}>Catalogue</button> et ajustez le % de marge.
                </div>
                {(() => {
                  const withOverride = Object.values(customProducts).filter(p => p.overrideMargin != null);
                  if (withOverride.length === 0) return <div style={{ color: C.textLight, fontSize: 13 }}>Aucune marge individuelle définie pour l'instant.</div>;
                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {withOverride.map(p => (
                        <div key={p.code} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: C.inputBg, borderRadius: 6, border: `1px solid ${C.border}` }}>
                              <div onClick={e => { e.stopPropagation(); setSelectedItems(prev => { const n = new Set(prev); n.has(String(p.code)) ? n.delete(String(p.code)) : n.add(String(p.code)); return n; }); }} style={{ width: 26, height: 26, borderRadius: 6, border: `3px solid ${selectedItems.has(String(p.code)) ? "#3b82f6" : "#94a3b8"}`, background: selectedItems.has(String(p.code)) ? "#3b82f6" : "rgba(255,255,255,0.12)", boxShadow: selectedItems.has(String(p.code)) ? "0 0 8px rgba(59,130,246,0.5)" : "inset 0 0 0 1px rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>{selectedItems.has(String(p.code)) ? "✓" : ""}</div>
                          <div>
                            <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{p.name}</span>
                            <span style={{ fontSize: 11, color: C.textMuted, marginLeft: 8 }}>#{p.code} · {p.category}</span>
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: CAT_COLORS[p.category] }}>{Math.round(p.overrideMargin * 100)}% <span style={{ fontSize: 11, color: C.textMuted, fontWeight: 400 }}>(cat: {Math.round((categoryMargins[p.category] ?? DEFAULT_MARGINS[p.category]) * 100)}%)</span></div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
              <Palmares C={C} history={liveHistory} />
            </div>
          );
        })()}

      </div>      {/* Rapport tab - desktop */}
      {tab === "rapport" && (
        <div style={{ padding: "20px 16px", maxWidth: 900, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <div style={{ fontWeight: 700, fontSize: 22, color: "#f1f5f9" }}>Liste de réapprovisionnement</div>
            <div style={{ display: "flex", gap: 8 }}><button onClick={() => window.print()} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", background: "#1e40af", border: "none", borderRadius: 8, color: "white", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>🖨️ Imprimer PDF</button><button onClick={() => { if (window.confirm("Recommencer le rapport de cette semaine?")) { const now = new Date(); const jan1 = new Date(now.getFullYear(), 0, 1); const week = Math.ceil(((now - jan1) / 86400000 + jan1.getDay() + 1) / 7); const wKey = "report_" + now.getFullYear() + "_" + String(week).padStart(2, "0"); localStorage.removeItem(wKey); fetch("/api/report-data" + "?key=" + wKey, { method: "DELETE" }).catch(() => {}); setRapportData({}); } }} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", background: "#dc2626", border: "none", borderRadius: 8, color: "white", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>🔄 Recommencer</button></div>
          </div>
          <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 20 }}>Items vendus cette semaine — triés par quantité</div>
          {rapportLoading && <div style={{ color: "#94a3b8", textAlign: "center", padding: 40 }}>Chargement...</div>}
          {!rapportLoading && rapportData && rapportData.items && rapportData.items.length > 0 && (
            <div>
              <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 140, background: "#0f172a", borderRadius: 10, padding: 16, border: "1px solid #334155" }}>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>PRODUITS UNIQUES</div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: "#f1f5f9" }}>{rapportData.items.length}</div>
                </div>
                <div style={{ flex: 1, minWidth: 140, background: "#0f172a", borderRadius: 10, padding: 16, border: "1px solid #334155" }}>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>QTÉ TOTALE</div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: "#3b82f6" }}>{rapportData.items.reduce((s, it) => s + (it.qty || 0), 0)}</div>
                </div>
              </div>
              {(() => {
                const sorted = [...rapportData.items].sort((a, b) => (b.qty || 0) - (a.qty || 0));
                const cats = {};
                sorted.forEach(it => { const c = it.category || "Autre"; if (!cats[c]) cats[c] = []; cats[c].push(it); });
                return Object.entries(cats).map(([cat, items]) => (
                  <div key={cat} style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 8, textTransform: "uppercase", letterSpacing: 1 }}>{cat} ({items.length})</div>
                    <div style={{ background: "#0f172a", borderRadius: 10, border: "1px solid #334155", overflow: "hidden" }}>
                      {items.map((it, i) => (
                        <div key={it.code} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", borderBottom: i < items.length - 1 ? "1px solid #1e293b" : "none" }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "#f1f5f9" }}>{it.name}</div>
                            <div style={{ fontSize: 11, color: "#64748b" }}>#{it.code}{it.dim ? " · " + it.dim : ""}</div>
                          </div>
                          <div style={{ background: "#1e40af", color: "white", fontWeight: 700, fontSize: 14, padding: "4px 12px", borderRadius: 8, minWidth: 40, textAlign: "center" }}>{it.qty}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ));
              })()}
            </div>
          )}
          {!rapportLoading && (!rapportData || !rapportData.items || rapportData.items.length === 0) && (
            <div style={{ textAlign: "center", padding: "60px 20px", color: "#475569" }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
              <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>Aucune donnée cette semaine</div>
              <div style={{ fontSize: 13 }}>Ajoutez des factures au rapport depuis l'onglet facture pour voir la liste ici.</div>
            </div>
          )}
        </div>
      )}
      {/* New category modal - desktop */}
      {showNewCatForm && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#1e293b', borderRadius: 16, padding: 28, width: 320, border: '1px solid #334155' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#f1f5f9', marginBottom: 20 }}>Nouvelle catégorie</div>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>Nom</div>
              <input value={newCatName} onChange={e => setNewCatName(e.target.value)}
                style={{ width: '100%', background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: '8px 12px', color: '#f1f5f9', fontSize: 14 }}
                placeholder="Ex: Électricité" />
            </div>
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>Couleur</div>
              <input type="color" value={newCatColor} onChange={e => setNewCatColor(e.target.value)}
                style={{ width: 48, height: 36, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'none' }} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => { setShowNewCatForm(false); setNewCatName(''); }}
                style={{ flex: 1, padding: '10px 0', borderRadius: 8, border: '1px solid #334155', background: 'transparent', color: '#94a3b8', cursor: 'pointer', fontSize: 14 }}>
                Annuler
              </button>
              <button onClick={() => { if (!newCatName.trim()) return; const nc = { name: newCatName.trim(), color: newCatColor }; const upd = [...customCategories, nc]; setCustomCategories(upd); localStorage.setItem('customCats', JSON.stringify(upd)); setShowNewCatForm(false); setNewCatName(''); setNewCatColor('#7c3aed'); }}
                style={{ flex: 1, padding: '10px 0', borderRadius: 8, border: 'none', background: '#7c3aed', color: 'white', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                Créer
              </button>
            </div>
          </div>
        </div>
      )}
      {editingCategoryFor !== null && <div onClick={() => setEditingCategoryFor(null)} style={{ position: 'fixed', inset: 0, zIndex: 299 }} />}
{/* fin content maxWidth:1200 */}
      {/* MODALS HORAIRE - desktop */}
      {showEvForm && <EventFormModal C={C} evForm={evForm} setEvForm={setEvForm} editingEvId={editingEvId} saveEventForm={saveEventForm} events={listSchedule} onClose={()=>{setShowEvForm(false);setEditingEvId(null);setEvForm(EMPTY_EV_FORM);}} />}
      <WhoPrompt C={C} />
      <AssistantChat C={C} isMobile={false} />
        {showAccounts && <AccountMenu C={C} onClose={() => setShowAccounts(false)} onLogout={doLogout} />}
        <SheetHost C={C} products={{ ...PRODUCTS, ...customProducts }} onUpdateCost={updateProductCost} onSetRings={setProductRings} onSetMargin={setProductMargin} catMargin={(cat) => categoryMargins[cat] ?? DEFAULT_MARGINS[cat] ?? 0.30} onAdd={(code) => { addProduct(code, 1); if (pendingReviewRef.current.length === 0) setTab('invoice'); }} />
        <ArriveAssistant C={C} events={listSchedule} today={new Date().toLocaleDateString('en-CA')} onArrive={arriveAt} onLeave={leaveAt} onOpenEvent={openEventDay} />
{sigState.eventId && <SigPadModal C={C} sigState={sigState} event={listSchedule.find(e=>e.id===sigState.eventId)} onClose={()=>setSigState(EMPTY_SIG_STATE)} onSave={(canvasEl)=>saveSig(canvasEl,sigState.eventId)} sigCanvasRef={sigCanvasRef} startSig={startSig} />}
    </div>
  );
}

// ── MODAL FORMULAIRE ÉVÉNEMENT ─────────────────────────────────────────────
function EventFormModal({ C, evForm, setEvForm, editingEvId, saveEventForm, events, onClose }) {
  const f = (k,v) => setEvForm(p => ({ ...p, [k]: v }));
  // Avertissement de double réservation (n'empêche jamais d'enregistrer)
  const overlaps = findOverlaps({ ...evForm, id: editingEvId || '__new__', endDate: evForm.endDate && evForm.endDate > evForm.date ? evForm.endDate : '', time: evForm.allDay ? '' : evForm.time, allDay: !!evForm.allDay }, events || []);
  const canSave = !!evForm.title.trim() && !!evForm.date && (!!evForm.allDay || !!evForm.time);
  const inp = (label, key, type='text', extra={}) => (
    <div style={{ marginBottom:12 }}>
      <label style={{ fontSize:12, fontWeight:700, color:C.textMuted, display:'block', marginBottom:4 }}>{label}</label>
      <input type={type} value={evForm[key]} onChange={e=>f(key,e.target.value)} {...extra}
        style={{ width:'100%', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:'10px 12px', color:C.text, fontFamily:'inherit', fontSize:14, outline:'none', boxSizing:'border-box' }} />
    </div>
  );
  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.7)', zIndex:200, display:'flex', alignItems:'center', justifyContent:'center', padding:'calc(env(safe-area-inset-top, 0px) + 10px) 12px calc(env(safe-area-inset-bottom, 0px) + 10px)', boxSizing:'border-box' }}>
      {/* Titre et boutons toujours visibles; seuls les champs défilent */}
      <div style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:16, width:'100%', maxWidth:520, maxHeight:'100%', display:'flex', flexDirection:'column', overflow:'hidden', boxSizing:'border-box' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'14px 20px', borderBottom:`1px solid ${C.border}`, flexShrink:0 }}>
          <div style={{ fontSize:16, fontWeight:700, color:C.text }}>{editingEvId ? '✏️ Modifier le rendez-vous' : '+ Nouveau rendez-vous'}</div>
          <button onClick={onClose} style={{ background:'transparent', border:'none', color:C.textMuted, fontSize:20, cursor:'pointer', padding:'4px 8px' }}>✕</button>
        </div>
        <div style={{ flex:'1 1 auto', minHeight:0, overflowY:'auto', WebkitOverflowScrolling:'touch', overscrollBehavior:'contain', padding:'16px 20px' }}>
        {inp('Titre *', 'title')}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:12, fontWeight:700, color:C.textMuted, display:'block', marginBottom:4 }}>Date *</label>
            <input type="date" value={evForm.date} onChange={e=>f('date',e.target.value)} style={{ width:'100%', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:'10px 12px', color:C.text, fontFamily:'inherit', fontSize:14, outline:'none', boxSizing:'border-box' }} />
          </div>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:12, fontWeight:700, color:C.textMuted, display:'block', marginBottom:4 }}>Heure{evForm.allDay ? '' : ' *'}</label>
            <input type="time" value={evForm.time} onChange={e=>f('time',e.target.value)} style={{ width:'100%', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:'10px 12px', color:C.text, fontFamily:'inherit', fontSize:14, outline:'none', boxSizing:'border-box' }}  disabled={!!evForm.allDay}/>
          </div>
        </div>
        <label style={{ display:'flex', alignItems:'center', gap:10, marginBottom:12, cursor:'pointer' }}>
          <input type="checkbox" checked={!!evForm.allDay} onChange={e=>f('allDay',e.target.checked)} style={{ width:18, height:18, accentColor:C.accent }} />
          <span style={{ fontSize:14, color:C.text }}>Toute la journée (pas d'heure précise)</span>
        </label>
        <div style={{ marginBottom:12 }}>
          <label style={{ fontSize:12, fontWeight:700, color:C.textMuted, display:'block', marginBottom:4 }}>Date de fin (optionnel — chantier sur plusieurs jours)</label>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            <input type="date" value={evForm.endDate || ''} min={evForm.date || undefined} onChange={e=>f('endDate',e.target.value)} style={{ flex:1, minWidth:0, background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:'10px 12px', color:C.text, fontFamily:'inherit', fontSize:14, outline:'none', boxSizing:'border-box' }} />
            {evForm.endDate && <button type="button" onClick={() => f('endDate','')} style={{ background:'none', border:'none', color:C.textMuted, fontSize:12, textDecoration:'underline', cursor:'pointer', fontFamily:'inherit' }}>Effacer</button>}
          </div>
          {evForm.date && evForm.endDate && evForm.endDate > evForm.date && <div style={{ fontSize:11, color:C.textMuted, marginTop:4 }}>{eventDays({ date: evForm.date, endDate: evForm.endDate }).length} jours — l'heure de début s'applique à chaque journée.</div>}
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
          {inp('Client / Société', 'clientName')}
          {inp('Téléphone', 'clientPhone', 'tel')}
        </div>
        {inp('Courriel client', 'clientEmail', 'email')}
        <div style={{ marginBottom:12, padding:'10px 12px', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8 }}>
          <label style={{ display:'flex', alignItems:'center', gap:10, cursor:'pointer' }}>
            <input type="checkbox" checked={!!evForm.autoReminder} onChange={e=>f('autoReminder',e.target.checked)} style={{ width:18, height:18, accentColor:C.accent }} />
            <span style={{ fontSize:14, color:C.text }}>🔔 Rappel automatique au client (courriel, la veille vers 17 h)</span>
          </label>
          {evForm.autoReminder && !evForm.clientEmail && <div style={{ fontSize:12, color:'#c0392b', marginTop:6 }}>Ajoute un courriel client pour que le rappel parte.</div>}
          {evForm.autoReminder && evForm.autoReminderSentAt && <div style={{ fontSize:12, color:'#16a34a', marginTop:6 }}>✅ Rappel envoyé le {new Date(evForm.autoReminderSentAt).toLocaleDateString('fr-CA', { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' })}</div>}
        </div>
        <div style={{ marginBottom:12, padding:'10px 12px', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8 }}>
          <div style={{ fontSize:14, fontWeight:700, color:C.text, marginBottom:6 }}>🔔 Mes rappels (notification sur les 2 téléphones)</div>
          {[['eve','La veille à 17 h',false],['morning','Le jour même à 7 h',false],['h2','2 heures avant',true],['h1','1 heure avant',true]].map(([k,label,needsTime]) => {
            const dis = needsTime && !!evForm.allDay;
            const on = (evForm.myRem||[]).includes(k) && !dis;
            return (
              <label key={k} style={{ display:'flex', alignItems:'center', gap:10, padding:'4px 0', cursor: dis ? 'default' : 'pointer', opacity: dis ? 0.5 : 1 }}>
                <input type="checkbox" disabled={dis} checked={on} onChange={e => setEvForm(p => { const cur = p.myRem || []; return { ...p, myRem: e.target.checked ? [...cur.filter(x => x !== k), k] : cur.filter(x => x !== k) }; })} style={{ width:18, height:18, accentColor:C.accent }} />
                <span style={{ fontSize:14, color:C.text }}>{label}{dis ? ' (il faut une heure)' : ''}</span>
              </label>
            );
          })}
          <div style={{ fontSize:12, fontWeight:700, color:C.textMuted, margin:'10px 0 4px' }}>📝 Message libre (ex. « apporter le coude 2 po »)</div>
          <input type="text" value={evForm.memoText||''} placeholder="Message du rappel" onChange={e => { const v = e.target.value; setEvForm(p => {
            let d = p.memoDate, t = p.memoTime;
            if (v && !d && p.date) { const [yy,mm,dd] = p.date.split('-').map(Number); d = new Date(Date.UTC(yy, mm-1, dd-1)).toISOString().slice(0,10); }
            if (v && !t) t = '15:00';
            return { ...p, memoText: v, memoDate: d, memoTime: t };
          }); }} style={{ width:'100%', boxSizing:'border-box', padding:'10px 12px', fontSize:15, fontFamily:'inherit', background:C.bg, color:C.text, border:`1px solid ${C.border}`, borderRadius:8 }} />
          {evForm.memoText && (
            <div style={{ display:'flex', gap:8, marginTop:8 }}>
              <input type="date" value={evForm.memoDate||''} onChange={e => f('memoDate', e.target.value)} style={{ flex:1, minWidth:0, padding:'10px 12px', fontSize:15, fontFamily:'inherit', background:C.bg, color:C.text, border:`1px solid ${C.border}`, borderRadius:8 }} />
              <input type="time" value={evForm.memoTime||''} onChange={e => f('memoTime', e.target.value)} style={{ flex:1, minWidth:0, padding:'10px 12px', fontSize:15, fontFamily:'inherit', background:C.bg, color:C.text, border:`1px solid ${C.border}`, borderRadius:8 }} />
            </div>
          )}
          {evForm.memoText && evForm.memoTime && (evForm.memoTime < '05:00' || evForm.memoTime > '22:30') && <div style={{ fontSize:12, color:'#c0392b', marginTop:6 }}>Les rappels partent seulement entre 5 h et 22 h 30. Choisis une heure dans cette plage.</div>}
        </div>
        <AddressInput C={C} value={evForm.address} onChange={(address, geo) => setEvForm(p => ({ ...p, address, lat: geo ? geo.lat : null, lon: geo ? geo.lon : null }))} />
        <div style={{ marginBottom:12 }}>
          <label style={{ fontSize:12, fontWeight:700, color:C.textMuted, display:'block', marginBottom:4 }}>Durée estimée</label>
          <select value={evForm.duration} onChange={e=>f('duration',e.target.value)} style={{ width:'100%', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:'10px 12px', color:C.text, fontFamily:'inherit', fontSize:14, outline:'none', boxSizing:'border-box' }}>
            {['1','1.5','2','3','4','5','6','7','8'].map(h => <option key={h} value={h}>{h} heure{parseFloat(h)>1?'s':''}</option>)}
          </select>
        </div>
        <div style={{ marginBottom:12 }}>
          <label style={{ fontSize:12, fontWeight:700, color:C.textMuted, display:'block', marginBottom:4 }}>Type (couleur dans l'horaire)</label>
          <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
            {EV_TYPES.map(t => { const on = evForm.type === t.id; return (
              <button key={t.id} type="button" onClick={() => f('type', on ? '' : t.id)} style={{ padding:'7px 10px', borderRadius:16, border:`2px solid ${t.color}`, background:on?t.color:'transparent', color:on?'white':C.text, fontWeight:700, fontSize:12, cursor:'pointer', fontFamily:'inherit' }}>{t.label}</button>
            ); })}
          </div>
        </div>
        <div style={{ marginBottom:12 }}>
          <label style={{ fontSize:12, fontWeight:700, color:C.textMuted, display:'block', marginBottom:4 }}>Statut</label>
          <select value={evForm.status} onChange={e=>f('status',e.target.value)} style={{ width:'100%', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:'10px 12px', color:C.text, fontFamily:'inherit', fontSize:14, outline:'none', boxSizing:'border-box' }}>
            {Object.entries(EV_LABELS).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div style={{ marginBottom:12 }}>
          <label style={{ fontSize:12, fontWeight:700, color:C.textMuted, display:'block', marginBottom:4 }}>Notes / Description</label>
          <textarea value={evForm.notes} onChange={e=>f('notes',e.target.value)} rows={3} style={{ width:'100%', background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:'10px 12px', color:C.text, fontFamily:'inherit', fontSize:14, outline:'none', boxSizing:'border-box', resize:'vertical' }} />
        </div>
        {overlaps.length > 0 && (
          <div style={{ marginBottom:14, padding:'10px 12px', background:'rgba(217,119,6,0.14)', border:'1px solid #d97706', borderRadius:8, fontSize:13, color:C.text }}>
            <b>⚠️ Ça chevauche :</b>
            {overlaps.slice(0,4).map(o => <div key={o.id} style={{ overflowWrap:'anywhere' }}>• {o.title} — {o.date.slice(5)}{o.time ? ' à ' + fmtTime(o.time) : ''}{o.clientName ? ' (' + o.clientName + ')' : ''}</div>)}
            <div style={{ fontSize:11, color:C.textMuted, marginTop:4 }}>Tu peux enregistrer quand même (ex. deux chantiers en même temps).</div>
          </div>
        )}
        <label style={{ display:'flex', alignItems:'center', gap:10, cursor:'pointer' }}>
          <input type="checkbox" checked={evForm.needsSignature} onChange={e=>f('needsSignature',e.target.checked)} style={{ width:18, height:18 }} />
          <span style={{ fontSize:14, color:C.text }}>✍️ Entente de service — signature requise</span>
        </label>
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, padding:'12px 20px', borderTop:`1px solid ${C.border}`, flexShrink:0 }}>
          <button onClick={onClose} style={{ padding:12, background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, color:C.textMuted, cursor:'pointer', fontFamily:'inherit', fontSize:14 }}>Annuler</button>
          <button onClick={saveEventForm} disabled={!canSave} style={{ padding:12, background:!canSave?C.inputBg:C.accent, border:'none', borderRadius:8, color:!canSave?C.textLight:'white', cursor:!canSave?'not-allowed':'pointer', fontFamily:'inherit', fontSize:14, fontWeight:700 }}>
            {overlaps.length > 0 ? '⚠️ Enregistrer quand même' : editingEvId ? '✓ Enregistrer' : '+ Créer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── PAD DE SIGNATURE ────────────────────────────────────────────────────────
// ── TEXTE DE L'ENTENTE DE SERVICE ──────────────────────────────────────────
const AGREEMENT = {
  fr: [
    { title: "1. PARTIES ET OBJET", text: "La présente entente de service (« Entente ») est conclue entre Révolution Plomberie Inc., titulaire d'une licence RBQ en règle et détentrice d'une assurance responsabilité civile en vigueur (« l'Entrepreneur »), et le client identifié ci-dessous (« le Client »). L'Entrepreneur s'engage à réaliser les travaux de plomberie décrits dans la présente Entente conformément aux règles de l'art et aux codes en vigueur." },
    { title: "2. FRAIS MINIMUM D'APPEL DE SERVICE", text: "Le tarif minimum d'appel de service est de 300,00 $ CAD, non négociable. Ce montant comprend les deux (2) premières heures de main-d'œuvre sur place par plombier ainsi que des frais fixes de déplacement de 50,00 $ CAD pour tout déplacement dans notre zone de service standard. Ces frais sont exigibles à l'arrivée ou à la fin du service initial et s'appliquent même si les travaux sont complétés en moins de deux heures." },
    { title: "3. MAIN-D'ŒUVRE SUPPLÉMENTAIRE", text: "Toute heure de travail excédant les deux (2) premières heures incluses dans le tarif minimum sera facturée à 125,00 $ CAD par heure, par plombier, calculée par tranches de quinze (15) minutes. Services d'urgence ou hors heures (en dehors de lundi au vendredi, 8 h 00 – 16 h 00, ou les jours fériés) : majoration de 100 % sur les tarifs standard, communiquée avant la dépêche dans la mesure du possible." },
    { title: "4. MATÉRIAUX ET PIÈCES", text: "Les matériaux, pièces et équipements spécialisés requis ne sont pas inclus dans les tarifs de main-d'œuvre et sont facturés séparément. L'Entrepreneur se réserve le droit d'appliquer une majoration raisonnable sur les matériaux afin de couvrir l'approvisionnement, la manutention, le transport et la garantie. Une estimation des matériaux sera fournie lorsque possible, mais le coût final peut varier selon la disponibilité et les exigences spécifiques du chantier." },
    { title: "5. TAXES APPLICABLES", text: "Tous les prix et tarifs mentionnés dans la présente Entente sont exprimés en dollars canadiens (CAD) et sont sujets à la taxe sur les produits et services (TPS – 5 %) et à la taxe de vente du Québec (TVQ – 9,975 %), qui seront ajoutées à la facture finale. Le Client est responsable du paiement de toutes les taxes applicables." },
    { title: "6. ESTIMATIONS ET MODIFICATIONS", text: "Toute estimation fournie verbalement ou par écrit est basée sur les informations disponibles au moment de l'évaluation et constitue une approximation sujette à modification. Si des complications imprévues ou des travaux additionnels sont découverts en cours de chantier, l'Entrepreneur en informera le Client avant de procéder. Tout changement à la portée des travaux après la signature de la présente Entente devra être autorisé par le Client par écrit ou par voie électronique (courriel ou message texte consigné)." },
    { title: "7. MODALITÉS DE PAIEMENT", text: "Le paiement de la totalité des services et des matériaux est exigible à la fin des travaux, sauf entente écrite contraire. Modes de paiement acceptés : virement Interac, carte de crédit (Visa/Mastercard), argent comptant. Les chèques sont acceptés jusqu'à concurrence de 1 000,00 $ CAD; tout chèque sans provision entraîne des frais de 50,00 $ CAD. Les factures impayées après 5 jours ouvrables sont soumises à un intérêt de 2 % par mois (24 % par an) calculé à compter de la date d'échéance. Le Client accepte de rembourser l'Entrepreneur de tous les frais raisonnables engagés pour le recouvrement des montants en souffrance, incluant les honoraires d'avocat et les frais d'agence de recouvrement." },
    { title: "8. ANNULATION ET NO-SHOW", text: "Toute annulation ou report doit être communiqué à l'Entrepreneur au minimum 24 heures avant l'heure prévue du rendez-vous. En cas d'annulation tardive (moins de 24 heures) ou si l'Entrepreneur se présente et ne peut accéder au chantier ou commencer les travaux en raison de circonstances imputables au Client (personne absente, accès impossible, etc.), des frais d'annulation de 200,00 $ CAD seront facturés au Client." },
    { title: "9. RESPONSABILITÉS DU CLIENT ET ACCÈS", text: "Le Client est responsable de fournir un accès sûr, dégagé et adéquat à la zone de travail pour les plombiers de l'Entrepreneur. Cela inclut notamment l'absence d'obstructions, de débris ou de matières dangereuses, et l'accessibilité des vannes d'arrêt d'eau principales. L'Entrepreneur ne déplacera pas les effets personnels du Client. En cas d'accès restreint ou dangereux, l'Entrepreneur se réserve le droit de facturer le temps d'attente ou de reporter le service, ce qui pourrait entraîner des frais supplémentaires." },
    { title: "10. CONDITIONS CACHÉES ET IMPRÉVUS", text: "Le Client reconnaît que les systèmes de plomberie comportent souvent des composants cachés (tuyaux encastrés dans les murs, planchers ou fondations). L'Entrepreneur n'est pas responsable des conditions préexistantes, des défectuosités ou des dommages non apparents lors de l'évaluation initiale. Si des conditions imprévues (bois pourri, moisissures, amiante, dommages structuraux, fuites additionnelles, non-conformités au code, etc.) sont découvertes, l'Entrepreneur en informera le Client immédiatement. Les travaux nécessaires pour corriger ces problèmes feront l'objet d'une cotation distincte." },
    { title: "11. DOCUMENTATION PHOTOGRAPHIQUE", text: "L'Entrepreneur se réserve le droit de prendre des photographies avant, pendant et après la réalisation des travaux à des fins de documentation interne, de contrôle de la qualité et de preuve du travail accompli. Ces photographies peuvent être utilisées dans le cadre d'un litige ou d'une réclamation d'assurance. Aucune image permettant d'identifier personnellement le Client ou sa résidence ne sera publiée sur les réseaux sociaux ou dans des documents promotionnels sans le consentement écrit du Client." },
    { title: "12. GARANTIE", text: "L'Entrepreneur garantit sa main-d'œuvre pour une période d'un (1) an à compter de la date d'achèvement des travaux, spécifiquement pour le travail exécuté. Les pièces et matériaux fournis par l'Entrepreneur sont couverts par la garantie du fabricant, le cas échéant, et transmise au Client dans la mesure du possible. Cette garantie est nulle et non avenue en cas de mauvais usage, de négligence, de catastrophe naturelle, d'intervention par d'autres corps de métier ou de défauts préexistants non liés directement aux travaux effectués. La responsabilité totale de l'Entrepreneur en vertu de la présente Entente est limitée au montant total payé par le Client pour les services fournis. L'Entrepreneur n'est pas responsable des dommages indirects, accessoires, consécutifs ou punitifs." },
    { title: "13. PERMIS ET INSPECTIONS", text: "Sauf disposition contraire expressément convenue par écrit, l'obtention de tout permis requis et l'organisation des inspections relèvent de la seule responsabilité du Client. Si un permis est requis et non obtenu par le Client, l'Entrepreneur se réserve le droit d'interrompre les travaux jusqu'à l'obtention des autorisations nécessaires, sans pénalité pour l'Entrepreneur et avec possibilité de facturation additionnelle." },
    { title: "14. HYPOTHÈQUE LÉGALE DE CONSTRUCTION", text: "Le Client est informé qu'en vertu des articles 2726 et suivants du Code civil du Québec, l'Entrepreneur et ses fournisseurs de matériaux détiennent le droit de publier une hypothèque légale de construction sur l'immeuble visé par les travaux en garantie des sommes dues et impayées. Le Client renonce à tout recours contre l'Entrepreneur découlant de la publication d'une telle hypothèque en cas de non-paiement." },
    { title: "15. DROIT DE REFUS ET FIN DE SERVICE", text: "L'Entrepreneur se réserve le droit de refuser ou de mettre fin aux travaux à tout moment si : l'environnement de travail est jugé dangereux pour la santé ou la sécurité des plombiers; le Client est non coopératif, agressif ou tente d'entraver les travaux; il y a une violation manifeste des présentes conditions, incluant des impayés de services antérieurs; ou les travaux demandés excèdent la compétence ou les autorisations légales de l'Entrepreneur." },
    { title: "16. FORCE MAJEURE", text: "Aucune des parties ne pourra être tenue responsable d'un retard ou d'un manquement à ses obligations résultant d'un événement de force majeure, soit tout événement imprévisible, irrésistible et extérieur à la volonté des parties (notamment : catastrophe naturelle, incendie, inondation, pandémie, grève générale, interruption des services publics ou ordre gouvernemental). La partie affectée devra notifier l'autre partie sans délai et les parties conviendront de nouvelles modalités d'exécution." },
    { title: "17. LOI APPLICABLE ET RÈGLEMENT DES DIFFÉRENDS", text: "La présente Entente est régie par les lois de la province de Québec et du Canada, notamment le Code civil du Québec. En cas de litige, les parties s'engagent à tenter de régler leur différend à l'amiable dans un délai de trente (30) jours suivant l'avis écrit du litige. À défaut d'entente, tout différend sera soumis aux tribunaux compétents du district judiciaire de Montréal, Québec, à l'exclusion de tout autre tribunal." },
    { title: "18. SIGNATURE ÉLECTRONIQUE ET ACCEPTATION", text: "En apposant sa signature électronique sur le présent document via l'application de Révolution Plomberie Inc., le Client confirme avoir lu, compris et accepté intégralement les termes et conditions de la présente Entente de service. La signature électronique ainsi obtenue constitue une signature valide et exécutoire au sens de la Loi concernant le cadre juridique des technologies de l'information (LCCJTI, RLRQ c C-1.1) du Québec et a la même valeur légale qu'une signature manuscrite." },
  ],
  en: [
    { title: "1. PARTIES AND PURPOSE", text: "This Service Agreement (\"Agreement\") is entered into between Révolution Plomberie Inc., a duly licensed plumbing contractor holding a valid RBQ license and general liability insurance (\"Contractor\"), and the client identified below (\"Client\"). The Contractor agrees to perform the plumbing work described in this Agreement in accordance with industry standards and applicable codes." },
    { title: "2. MINIMUM SERVICE CALL FEE", text: "The minimum service call fee is $300.00 CAD, non-negotiable. This amount covers the first two (2) hours of on-site labor per plumber and a fixed travel/dispatch fee of $50.00 CAD within our standard service area. This fee is due upon arrival or completion of initial service and applies even if the work is completed in under two hours." },
    { title: "3. ADDITIONAL LABOR CHARGES", text: "Labor beyond the initial two (2) hours is billed at $125.00 CAD per hour, per plumber, in 15-minute increments. Emergency or after-hours services (outside Monday–Friday, 8:00 AM–4:00 PM, or on holidays) are subject to a 100% surcharge on standard labor rates, communicated prior to dispatch where possible." },
    { title: "4. MATERIALS AND PARTS", text: "All materials, parts, and specialized equipment are billed separately from labor. The Contractor reserves the right to apply a reasonable markup on materials to cover procurement, handling, transportation, and warranty. An estimate will be provided where feasible, but final costs may vary based on availability and job requirements." },
    { title: "5. APPLICABLE TAXES", text: "All prices are in Canadian dollars (CAD) and are subject to GST (5%) and QST (9.975%), which will be added to the final invoice. The Client is responsible for all applicable taxes." },
    { title: "6. ESTIMATES AND CHANGE ORDERS", text: "Any estimate provided verbally or in writing is an approximation based on information available at the time of assessment and is subject to change. If unforeseen complications or additional work are discovered during service, the Contractor will notify the Client before proceeding. Any change to the scope of work after signing this Agreement must be authorized by the Client in writing or electronically." },
    { title: "7. PAYMENT TERMS", text: "Full payment is due upon completion of work unless otherwise agreed in writing. Accepted payment methods: Interac e-transfer, credit card (Visa/Mastercard), cash. Cheques are accepted up to $1,000.00 CAD; returned cheques incur a $50.00 CAD fee. Unpaid invoices after 5 business days accrue interest at 2% per month (24% per annum) from the due date. The Client agrees to reimburse the Contractor for all reasonable collection costs, including legal and agency fees." },
    { title: "8. CANCELLATION AND NO-SHOW", text: "Cancellations or rescheduling must be communicated at least 24 hours before the scheduled appointment. Late cancellations (less than 24 hours) or situations where the Contractor arrives and cannot access the site or begin work due to Client-related issues (no one present, restricted access, etc.) will result in a $200.00 CAD cancellation/dispatch fee." },
    { title: "9. CLIENT RESPONSIBILITIES AND ACCESS", text: "The Client is responsible for providing safe, clear, and adequate access to the work area, including accessible water shutoffs. The Contractor will not move personal belongings. Restricted or unsafe access may result in waiting time charges or rescheduling with additional fees." },
    { title: "10. CONCEALED CONDITIONS AND UNFORESEEN ISSUES", text: "The Client acknowledges that plumbing systems often contain concealed components. The Contractor is not responsible for pre-existing conditions or non-apparent defects. If unforeseen conditions (rotted wood, mold, asbestos, structural damage, additional leaks, code non-compliance, etc.) are discovered, the Client will be notified immediately and additional work will be quoted separately." },
    { title: "11. PHOTOGRAPHIC DOCUMENTATION", text: "The Contractor reserves the right to take photographs before, during, and after work for documentation, quality control, and evidentiary purposes. No images identifying the Client or their property personally will be published on social media or promotional materials without prior written consent from the Client." },
    { title: "12. WARRANTY AND LIMITATION OF LIABILITY", text: "The Contractor warrants labor for one (1) year from the date of service completion for the specific work performed. Parts and materials carry the manufacturer's warranty where applicable. This warranty does not cover misuse, neglect, acts of God, work by others, or pre-existing conditions unrelated to the work performed. The Contractor's total liability is limited to the amount paid by the Client for the specific service. The Contractor is not liable for indirect, incidental, consequential, or punitive damages." },
    { title: "13. PERMITS AND INSPECTIONS", text: "Unless explicitly agreed in writing, obtaining all required permits and arranging inspections is the Client's sole responsibility. If a required permit is not obtained by the Client, the Contractor may halt work without penalty until proper authorization is secured, with potential for additional charges." },
    { title: "14. CONSTRUCTION HYPOTHEC (LEGAL LIEN)", text: "The Client acknowledges that under Articles 2726 et seq. of the Civil Code of Québec, the Contractor and its material suppliers have the right to register a legal construction hypothec (lien) on the property for unpaid amounts. The Client waives any claims against the Contractor arising from the registration of such hypothec in the event of non-payment." },
    { title: "15. RIGHT TO REFUSE OR TERMINATE SERVICE", text: "The Contractor reserves the right to refuse or terminate service at any time if the work environment is unsafe; the Client is uncooperative, abusive, or interferes with work; there is a clear breach of these terms including prior unpaid balances; or the requested work exceeds the Contractor's expertise or legal authority." },
    { title: "16. FORCE MAJEURE", text: "Neither party shall be held liable for delay or failure to perform obligations resulting from a force majeure event (natural disaster, fire, flood, pandemic, general strike, government order, or other unforeseeable and irresistible event). The affected party shall notify the other without delay and the parties shall agree on revised terms." },
    { title: "17. GOVERNING LAW AND DISPUTE RESOLUTION", text: "This Agreement is governed by the laws of the Province of Québec and Canada, including the Civil Code of Québec. In the event of a dispute, the parties agree to attempt amicable resolution within thirty (30) days of written notice. Failing resolution, disputes shall be submitted to the courts of the judicial district of Montreal, Québec, to the exclusion of all other jurisdictions." },
    { title: "18. ELECTRONIC SIGNATURE AND ACCEPTANCE", text: "By affixing their electronic signature to this document through the Révolution Plomberie Inc. application, the Client confirms having read, understood, and fully accepted the terms and conditions of this Service Agreement. The electronic signature obtained constitutes a valid and enforceable signature under Québec's Act to Establish a Legal Framework for Information Technology (LCCJTI, CQLR c C-1.1) and carries the same legal force as a handwritten signature." },
  ]
};

function SigPadModal({ C, sigState, event, onClose, onSave, sigCanvasRef, startSig }) {
  const [canvasEl, setCanvasEl] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [lang, setLang] = useState('fr');
  const setRef = el => { if(el && !canvasEl) { setCanvasEl(el); sigCanvasRef.current = el; } };
  const clear = () => { if(!canvasEl) return; const ctx=canvasEl.getContext('2d'); ctx.clearRect(0,0,canvasEl.width,canvasEl.height); };
  const logoUrl = (typeof process !== 'undefined' && process.env && process.env.PUBLIC_URL ? process.env.PUBLIC_URL : '') + '/logo.svg';
  const clauses = AGREEMENT[lang];
  const isFr = lang === 'fr';

  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.88)', zIndex:300, display:'flex', alignItems:'center', justifyContent:'center', padding:12 }}>
      <div style={{ background:'white', borderRadius:16, width:'100%', maxWidth:680, maxHeight:'96vh', display:'flex', flexDirection:'column', overflow:'hidden' }}>

        {/* ── EN-TÊTE FIXE ─────────────────────────────────── */}
        <div style={{ padding:'18px 24px 14px', borderBottom:'3px solid #0c2240', flexShrink:0 }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
            <img src={logoUrl} alt="Révolution Plomberie" style={{ height:52 }} />
            <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:6 }}>
              <div style={{ display:'flex', gap:4 }}>
                <button onClick={()=>setLang('fr')} style={{ padding:'4px 10px', background: isFr?'#0c2240':'#f3f4f6', border:'1px solid #ddd', borderRadius:'6px 0 0 6px', color: isFr?'white':'#555', cursor:'pointer', fontSize:12, fontWeight:700 }}>FR</button>
                <button onClick={()=>setLang('en')} style={{ padding:'4px 10px', background: !isFr?'#0c2240':'#f3f4f6', border:'1px solid #ddd', borderRadius:'0 6px 6px 0', color: !isFr?'white':'#555', cursor:'pointer', fontSize:12, fontWeight:700 }}>EN</button>
              </div>
              <button onClick={onClose} style={{ background:'transparent', border:'none', color:'#888', fontSize:20, cursor:'pointer', lineHeight:1 }}>✕</button>
            </div>
          </div>
          <div style={{ marginTop:12 }}>
            <div style={{ fontSize:17, fontWeight:800, color:'#0c2240', letterSpacing:.5 }}>{isFr ? 'ENTENTE DE SERVICE' : 'SERVICE AGREEMENT'}</div>
            <div style={{ fontSize:11, color:'#888', marginTop:2 }}>Révolution Plomberie Inc. · {new Date().toLocaleDateString(isFr?'fr-CA':'en-CA',{year:'numeric',month:'long',day:'numeric'})}</div>
          </div>
          {event && (
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'2px 16px', marginTop:10, fontSize:12, color:'#333' }}>
              {event.title && <div><strong>{isFr?'Travaux':'Work'}:</strong> {event.title}</div>}
              {event.clientName && <div><strong>{isFr?'Client':'Client'}:</strong> {event.clientName}</div>}
              {event.address && <div><strong>{isFr?'Adresse':'Address'}:</strong> {event.address}</div>}
              {event.time && <div><strong>{isFr?'Date/heure':'Date/time'}:</strong> {event.date} {isFr?'à':'at'} {event.time}</div>}
            </div>
          )}
        </div>

        {/* ── CONTENU DÉFILABLE ─────────────────────────────── */}
        {sigState.viewOnly ? (
          <div style={{ padding:24, overflowY:'auto', flex:1 }}>
            <div style={{ fontSize:13, color:'#555', marginBottom:12 }}>
              {isFr ? `Entente signée le ${event?.signedAt ? new Date(event.signedAt).toLocaleDateString('fr-CA',{year:'numeric',month:'long',day:'numeric'}) : '—'}` : `Agreement signed on ${event?.signedAt ? new Date(event.signedAt).toLocaleDateString('en-CA') : '—'}`}
            </div>
            <img src={sigState.sigData} alt="Signature" style={{ border:'1px solid #ddd', borderRadius:8, maxWidth:'100%' }} />
            <button onClick={onClose} style={{ width:'100%', marginTop:16, padding:13, background:'#0c2240', border:'none', borderRadius:8, color:'white', fontWeight:700, fontSize:14, cursor:'pointer' }}>{isFr?'Fermer':'Close'}</button>
          </div>
        ) : (
          <>
            {/* Clauses défilables */}
            <div style={{ overflowY:'auto', flex:1, padding:'16px 24px' }}>
              {clauses.map((c,i) => (
                <div key={i} style={{ marginBottom:14 }}>
                  <div style={{ fontSize:12, fontWeight:800, color:'#0c2240', marginBottom:3, textTransform:'uppercase', letterSpacing:.4 }}>{c.title}</div>
                  <div style={{ fontSize:12, color:'#333', lineHeight:1.65 }}>{c.text}</div>
                </div>
              ))}
              <div style={{ marginTop:12, padding:12, background:'#f0f4ff', borderRadius:8, border:'1px solid #c7d6f7', fontSize:11, color:'#0c2240' }}>
                {isFr ? '⚖️ Ce contrat est régi par le Code civil du Québec et la Loi sur la protection du consommateur (LPC). La signature électronique ci-dessous a la même valeur légale qu\'une signature manuscrite en vertu de la LCCJTI (RLRQ c C-1.1).'
                      : '⚖️ This agreement is governed by the Civil Code of Québec and the Consumer Protection Act. The electronic signature below has the same legal force as a handwritten signature under Québec\'s LCCJTI (CQLR c C-1.1).'}
              </div>
            </div>

            {/* ── ZONE DE SIGNATURE FIXE EN BAS ─────────────── */}
            <div style={{ padding:'14px 24px 20px', borderTop:'2px solid #e5e7eb', flexShrink:0, background:'#fafafa' }}>
              {/* Checkbox acceptation */}
              <label style={{ display:'flex', alignItems:'flex-start', gap:10, marginBottom:14, cursor:'pointer' }}>
                <input type="checkbox" checked={agreed} onChange={e=>setAgreed(e.target.checked)} style={{ width:18, height:18, marginTop:2, flexShrink:0, accentColor:'#0c2240' }} />
                <span style={{ fontSize:13, color:'#333', lineHeight:1.5 }}>
                  {isFr ? 'J\'ai lu, compris et j\'accepte intégralement les termes et conditions de l\'entente de service ci-dessus.' : 'I have read, understood, and fully accept the terms and conditions of the service agreement above.'}
                </span>
              </label>

              {/* Pad signature */}
              <div style={{ fontSize:12, color:'#555', marginBottom:6, fontWeight:600 }}>
                {isFr ? 'Signature du client :' : 'Client signature:'}
              </div>
              <canvas ref={setRef} width={620} height={130}
                onMouseDown={e=>startSig(e,canvasEl)} onTouchStart={e=>startSig(e,canvasEl)}
                style={{ border:'2px solid #0c2240', borderRadius:8, width:'100%', height:130, background:'white', touchAction:'none', display:'block', cursor:'crosshair' }} />
              <div style={{ fontSize:11, color:'#aaa', marginTop:4, marginBottom:12 }}>
                {isFr ? '✍️ Signez avec votre doigt ou la souris' : '✍️ Sign with your finger or mouse'}
              </div>

              {/* Boutons */}
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8 }}>
                <button onClick={onClose} style={{ padding:11, background:'#f3f4f6', border:'1px solid #ddd', borderRadius:8, color:'#555', cursor:'pointer', fontSize:13 }}>{isFr?'Annuler':'Cancel'}</button>
                <button onClick={clear} style={{ padding:11, background:'#fee2e2', border:'1px solid #fca5a5', borderRadius:8, color:'#c0392b', cursor:'pointer', fontSize:13 }}>🗑️ {isFr?'Effacer':'Clear'}</button>
                <button onClick={()=>{ if(agreed) onSave(canvasEl); }} disabled={!agreed}
                  style={{ padding:11, background:agreed?'#0c2240':'#c8d3e0', border:'none', borderRadius:8, color:'white', fontWeight:700, cursor:agreed?'pointer':'not-allowed', fontSize:13 }}>
                  {agreed ? `✅ ${isFr?'Confirmer':'Confirm'}` : `🔒 ${isFr?'Accepter d\'abord':'Accept first'}`}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
