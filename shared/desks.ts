export type CampusDesk = {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  instructions: string;
  hours: string;
  sensitive: boolean;
  active: boolean;
};
export function nearestDesks(
  desks: CampusDesk[],
  lat: number,
  lng: number,
  sensitive = false,
) {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  )
    return [];
  const rad = (v: number) => (v * Math.PI) / 180;
  return desks
    .filter((d) => d.active && (!sensitive || d.sensitive))
    .map((d) => {
      const a =
        Math.sin(rad(d.lat - lat) / 2) ** 2 +
        Math.cos(rad(lat)) *
          Math.cos(rad(d.lat)) *
          Math.sin(rad(d.lng - lng) / 2) ** 2;
      return {
        ...d,
        metres: Math.round(
          6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a))),
        ),
      };
    })
    .sort((a, b) => a.metres - b.metres)
    .slice(0, 3);
}
