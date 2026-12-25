export type V28CameraMode = 'overview' | 'explore' | 'focus';

export type V28NpcAnimState = 'idle' | 'greet' | 'point' | 'talk' | 'listen' | 'farewell';

export interface V28RemoteAvatarView {
  sessionId: string;
  name: string;
  color: string;
  x: number;
  z: number;
  rotationY: number;
}

export type NpcSessionState = 'IDLE' | 'LOADING' | 'SPEAKING' | 'PAUSED' | 'COMPLETED' | 'ERROR';

export type NpcConsultationMode = 'idle' | 'booth' | 'product';

export interface HighlightedBoothProduct {
  boothId: string;
  slotId: string;
  productId: string;
  productName: string;
}
