export const FT_TO_M = 0.3048;

export class CoordMapper {
  constructor(centerFt = [15.68, 19.96]) {
    this.cxFt = centerFt[0];
    this.cyFt = centerFt[1];
  }

  toWorldX(xFt) {
    return (xFt - this.cxFt) * FT_TO_M;
  }

  toWorldZ(yFt) {
    return -(yFt - this.cyFt) * FT_TO_M;
  }

  toWorldY(elevFt) {
    return elevFt * FT_TO_M;
  }

  lenM(ft) {
    return ft * FT_TO_M;
  }

  /**
   * Convert a blueprint box [x1, y1, x2, y2] (in feet) to Three.js { cx, cz, widthM, depthM }
   */
  boxToWorld(x1Ft, y1Ft, x2Ft, y2Ft) {
    const wx1 = this.toWorldX(x1Ft);
    const wx2 = this.toWorldX(x2Ft);
    const wz1 = this.toWorldZ(y1Ft);
    const wz2 = this.toWorldZ(y2Ft);
    return {
      cx: (wx1 + wx2) * 0.5,
      cz: (wz1 + wz2) * 0.5,
      minX: Math.min(wx1, wx2),
      maxX: Math.max(wx1, wx2),
      minZ: Math.min(wz1, wz2),
      maxZ: Math.max(wz1, wz2),
      widthM: Math.abs(wx2 - wx1),
      depthM: Math.abs(wz2 - wz1)
    };
  }
}
