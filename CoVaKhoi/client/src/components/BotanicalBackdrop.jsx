import React from 'react';

export default function BotanicalBackdrop() {
  return (
    <div className="botanicalLayer" aria-hidden="true">
      {/* Top-left olive & eucalyptus cluster */}
      <svg
        className="leafCluster leafTopLeft"
        viewBox="0 0 260 360"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="leafShadowL" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="3" dy="6" stdDeviation="6" floodColor="#102a38" floodOpacity="0.12" />
          </filter>
        </defs>
        {/* Olive branch */}
        <g className="swayA" filter="url(#leafShadowL)">
          <path d="M18 330 C44 250, 72 175, 118 74" stroke="#6f874a" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M74 176 C95 148, 128 132, 168 124 C146 158, 112 178, 74 176Z" fill="#779150" />
          <path d="M76 174 C104 156, 134 142, 162 128" stroke="#90a968" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M98 122 C84 88, 92 50, 112 22 C126 56, 122 92, 98 122Z" fill="#829b59" />
          <path d="M100 118 C105 84, 108 56, 112 28" stroke="#9cb573" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M62 212 C32 192, 14 162, 6 128 C38 142, 60 174, 62 212Z" fill="#6b8447" />
          <path d="M58 206 C38 182, 22 158, 11 134" stroke="#859e5f" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M112 104 C138 86, 174 84, 206 96 C176 118, 142 122, 112 104Z" fill="#7c9654" />
          <path d="M116 104 C144 98, 172 95, 198 96" stroke="#95ae6d" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M44 260 C20 248, 6 226, 2 200 C26 212, 42 234, 44 260Z" fill="#789251" />
        </g>

        {/* Rounded sage eucalyptus cluster */}
        <g className="swayB" filter="url(#leafShadowL)">
          <path d="M10 345 C42 308, 76 274, 116 236" stroke="#5d8476" strokeWidth="2.6" strokeLinecap="round" />
          <ellipse cx="64" cy="276" rx="22" ry="30" transform="rotate(-24 64 276)" fill="#6f9c8c" />
          <ellipse cx="106" cy="244" rx="20" ry="28" transform="rotate(14 106 244)" fill="#7aa897" />
          <ellipse cx="122" cy="292" rx="19" ry="26" transform="rotate(42 122 292)" fill="#669383" />
          <path d="M64 298 L64 254" stroke="#8cb7a7" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M104 266 L108 224" stroke="#95c0b0" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      </svg>

      {/* Top-right pinnate fern & golden sprig */}
      <svg
        className="leafCluster leafTopRight"
        viewBox="0 0 280 380"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="leafShadowR" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="-3" dy="6" stdDeviation="6" floodColor="#102a38" floodOpacity="0.12" />
          </filter>
        </defs>
        {/* Golden-olive delicate sprig */}
        <g className="swayB" filter="url(#leafShadowR)">
          <path d="M250 320 C216 254, 188 188, 152 110" stroke="#b9bf77" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M204 222 C180 212, 164 196, 158 176 C180 184, 198 200, 204 222Z" fill="#d9db92" opacity="0.88" />
          <path d="M180 172 C154 166, 136 150, 130 130 C154 136, 172 152, 180 172Z" fill="#e1e39d" opacity="0.88" />
          <path d="M214 236 C230 216, 246 204, 266 202 C250 222, 234 234, 214 236Z" fill="#cfd489" opacity="0.85" />
        </g>

        {/* Deep forest pinnate leaf */}
        <g className="swayA" filter="url(#leafShadowR)">
          <path d="M268 354 C228 272, 192 186, 138 64" stroke="#456958" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M148 86 C122 66, 106 42, 102 18 C126 32, 142 58, 148 86Z" fill="#4f7765" />
          <path d="M168 128 C124 114, 90 92, 68 62 C106 74, 142 96, 168 128Z" fill="#557e6b" />
          <path d="M188 172 C140 160, 104 140, 80 112 C122 122, 160 144, 188 172Z" fill="#4b7260" />
          <path d="M208 218 C160 208, 122 192, 98 166 C140 174, 178 194, 208 218Z" fill="#537b68" />
          <path d="M228 264 C182 258, 148 244, 126 222 C164 228, 200 242, 228 264Z" fill="#486e5c" />
          <path d="M166 124 C188 94, 218 76, 250 68 C228 98, 198 118, 166 124Z" fill="#5b8471" />
          <path d="M186 168 C210 140, 240 124, 272 118 C250 146, 220 164, 186 168Z" fill="#4f7764" />
          <path d="M206 214 C230 190, 256 176, 278 172 C260 196, 236 210, 206 214Z" fill="#58816e" />
        </g>
      </svg>

      {/* Bottom-left delicate fern sprig */}
      <svg
        className="leafCluster leafBottomLeft"
        viewBox="0 0 220 260"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <g className="swayB" filter="url(#leafShadowL)">
          <path d="M14 252 C42 196, 76 138, 118 68" stroke="#608474" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M44 196 C18 182, 6 160, 4 136 C28 150, 42 172, 44 196Z" fill="#709a88" />
          <path d="M68 156 C44 140, 32 118, 30 94 C54 108, 66 130, 68 156Z" fill="#7ca795" />
          <path d="M92 116 C70 100, 60 78, 60 54 C82 70, 92 92, 92 116Z" fill="#679180" />
          <path d="M56 176 C84 166, 114 166, 142 176 C116 192, 84 194, 56 176Z" fill="#7aa492" />
          <path d="M82 134 C110 124, 138 124, 164 134 C138 148, 108 150, 82 134Z" fill="#6f9887" />
        </g>
      </svg>

      {/* Bottom-right olive leaf accent */}
      <svg
        className="leafCluster leafBottomRight"
        viewBox="0 0 220 260"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <g className="swayA" filter="url(#leafShadowR)">
          <path d="M206 250 C172 198, 142 146, 106 72" stroke="#6a854b" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M168 190 C138 178, 114 160, 98 136 C130 144, 154 162, 168 190Z" fill="#789456" />
          <path d="M142 144 C112 132, 90 112, 78 88 C108 98, 130 118, 142 144Z" fill="#829f5f" />
          <path d="M116 96 C100 68, 98 40, 108 16 C124 42, 128 70, 116 96Z" fill="#6f8b4e" />
          <path d="M156 170 C182 152, 204 146, 218 148 C202 170, 180 180, 156 170Z" fill="#7e9b5c" />
        </g>
      </svg>

      {/* Gently drifting single leaves along the outer edges */}
      <svg className="floatingLeaf float1" viewBox="0 0 40 40" fill="none">
        <path d="M8 32 C10 16, 20 8, 34 6 C32 20, 24 30, 8 32Z" fill="#779352" opacity="0.72" />
        <path d="M10 30 C18 22, 24 15, 31 8" stroke="#98b372" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
      <svg className="floatingLeaf float2" viewBox="0 0 40 40" fill="none">
        <path d="M6 28 C12 12, 24 6, 36 10 C28 24, 18 32, 6 28Z" fill="#6d9989" opacity="0.65" />
        <path d="M8 27 C17 20, 25 14, 33 11" stroke="#93bdad" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
      <svg className="floatingLeaf float3" viewBox="0 0 40 40" fill="none">
        <path d="M10 34 C8 18, 18 8, 32 8 C30 22, 22 32, 10 34Z" fill="#c9cf82" opacity="0.7" />
      </svg>
      <svg className="floatingLeaf floatCenter1" viewBox="0 0 40 40" fill="none">
        <path d="M8 32 C10 16, 20 8, 34 6 C32 20, 24 30, 8 32Z" fill="#779352" opacity="0.52" />
      </svg>
      <svg className="floatingLeaf floatCenter2" viewBox="0 0 40 40" fill="none">
        <path d="M6 28 C12 12, 24 6, 36 10 C28 24, 18 32, 6 28Z" fill="#6d9989" opacity="0.48" />
      </svg>
      <svg className="floatingLeaf floatCenter3" viewBox="0 0 40 40" fill="none">
        <path d="M10 34 C8 18, 18 8, 32 8 C30 22, 22 32, 10 34Z" fill="#829f5f" opacity="0.46" />
      </svg>
      <svg className="floatingLeaf floatCenter4" viewBox="0 0 40 40" fill="none">
        <path d="M8 32 C10 16, 20 8, 34 6 C32 20, 24 30, 8 32Z" fill="#c9cf82" opacity="0.45" />
      </svg>
      <svg className="floatingLeaf float4" viewBox="0 0 40 40" fill="none">
        <path d="M8 32 C10 16, 20 8, 34 6 C32 20, 24 30, 8 32Z" fill="#829f5f" opacity="0.55" />
      </svg>
      <svg className="floatingLeaf float5" viewBox="0 0 40 40" fill="none">
        <path d="M6 28 C12 12, 24 6, 36 10 C28 24, 18 32, 6 28Z" fill="#6d9989" opacity="0.52" />
      </svg>
      <svg className="floatingLeaf float6" viewBox="0 0 40 40" fill="none">
        <path d="M10 34 C8 18, 18 8, 32 8 C30 22, 22 32, 10 34Z" fill="#c9cf82" opacity="0.54" />
      </svg>
    </div>
  );
}
