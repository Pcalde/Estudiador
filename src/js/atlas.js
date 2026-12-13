// Persistencia local por perfil en la DB ya existente. No toca graphData ni FSRS.
const Atlas = (()=>{
    const key=(asig,scope)=>'atlas:v1:'+JSON.stringify([asig,scope]);
    const load=(asig,scope)=>DB.getVar(key(asig,scope));
    const save=(asig,scope,map,progress)=>DB.setVar(key(asig,scope),{map,progress});
    function demo(){const cards=structuredClone(AtlasDemo.cards), islands=structuredClone(AtlasDemo.islands);const edges=AtlasEngine.normalize(AtlasDemo.edges,new Set(cards.map(c=>String(c.id))));return {cards,map:{version:1,signature:AtlasEngine.signature(cards),cardIds:cards.map(c=>c.id),islands,edges,source:'demo'}};}
    return {load,save,demo};
})();
