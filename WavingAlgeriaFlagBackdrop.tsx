import React from 'react';
​export const WavingAlgeriaFlagBackdrop: React.FC = () => {
return (
<div className="relative w-full h-full overflow-hidden bg-gray-900 flex items-center justify-center">
{/* Flag Background /}
<div className="relative w-72 h-48 rounded-lg shadow-2xl overflow-hidden border border-gray-700 flex">
{/ Green half /}
<div className="w-1/2 h-full bg-green-600"></div>
{/ White half /}
<div className="w-1/2 h-full bg-white relative flex items-center justify-center">
{/ Red Crescent and Star /}
<div className="relative flex items-center justify-center">
{/ Red Crescent /}
<div className="w-16 h-16 rounded-full border-4 border-red-500 clip-crescent"></div>
{/ Red Star */}
<div className="absolute right-1 text-red-500 text-xl font-bold">★</div>
</div>
</div>
</div>
</div>
);
};
