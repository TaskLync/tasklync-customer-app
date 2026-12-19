/**
 * Google Maps styles (Android / PROVIDER_GOOGLE). On iOS the Apple map follows `userInterfaceStyle`.
 * Native Google Maps POIs (universities, hostels, restaurants, shops, hospitals, landmarks, parks,
 * transit stations) and their zoom-based labels/icons are kept FULLY VISIBLE in both light and dark
 * themes — zero `poi` / `poi.business` / `labels.icon` suppression rules.
 */
export const DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#1b1f24' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9aa3af' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#121417' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2b3036' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#cbd5e1' }] },
  { featureType: 'poi', elementType: 'labels.text.stroke', stylers: [{ color: '#121417' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#16231b' }] },
  { featureType: 'poi.school', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#21272e' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2b3036' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#b0b8c4' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#333a41' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a424a' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0e1a24' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#6e8294' }] },
];

/** Light theme: native Google Maps POIs, landmarks, restaurants, hostels, schools & roads visible. */
export const LIGHT_MAP_STYLE = [
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#e6f4ea' }] },
  { featureType: 'poi.school', elementType: 'geometry', stylers: [{ color: '#f1f3f4' }] },
  { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#fde293' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#f5cb5c' }] },
  { featureType: 'road.arterial', elementType: 'labels.text.fill', stylers: [{ color: '#374151' }] },
  { featureType: 'road.local', elementType: 'labels.text.fill', stylers: [{ color: '#6b7280' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#cfe8f7' }] },
];
