(function(root,factory){
    'use strict';
    const api=factory();
    if(typeof module==='object'&&module.exports)module.exports=api;
    else root.SkillAtlasMotion=api;
})(typeof globalThis==='object'?globalThis:this,function(){
    'use strict';
    const EASING='cubic-bezier(0.165, 0.84, 0.44, 1)';
    function createMotion({mediaQuery=null,page=null}={}){
        const active=new Map();
        let suspended=false,disposed=false,listening=false;

        function cancel(node){
            const entry=active.get(node);
            if(!entry)return;
            active.delete(node);
            entry.animation.onfinish=null;
            entry.animation.oncancel=null;
            entry.animation.cancel();
            return entry.phase;
        }
        function play(node,{phase='enter',centered=false,utility=false,onComplete}={}){
            cancel(node);
            if(disposed||suspended||typeof node?.animate!=='function'){
                onComplete?.();
                return;
            }
            const fadeOnly=!!mediaQuery?.matches||utility;
            const enter=phase==='enter';
            const anchor=centered?'translateX(-50%) ':'';
            const start={opacity:enter?0:1};
            const end={opacity:enter?1:0};
            if(!fadeOnly){
                const resting=anchor+'translate3d(0, 0, 0) scale(1)';
                const displaced=anchor+'translate3d(0, 6px, 0) scale(0.96)';
                start.transform=enter?displaced:resting;
                end.transform=enter?resting:displaced;
            }
            const duration=utility?80:mediaQuery?.matches?150:enter?220:180;
            let animation;
            try{animation=node.animate([start,end],{duration,easing:EASING,fill:'both'});}
            catch{onComplete?.();return;}
            const entry={animation,phase,finish:null};
            entry.finish=()=>{
                if(active.get(node)!==entry)return;
                cancel(node);
                onComplete?.();
            };
            active.set(node,entry);
            animation.onfinish=entry.finish;
            // An external cancellation still settles an exit. Replacement
            // cancellation detaches this callback before cancel() is called.
            animation.oncancel=entry.finish;
        }
        function finishAll(){for(const entry of [...active.values()])entry.finish();}
        function attach(){
            if(listening||disposed)return;
            mediaQuery?.addEventListener?.('change',finishAll);
            listening=true;
        }
        function detach(){
            if(!listening)return;
            mediaQuery?.removeEventListener?.('change',finishAll);
            listening=false;
        }
        function suspend(){suspended=true;detach();finishAll();}
        function resume(){if(!disposed){suspended=false;attach();}}
        function dispose(){
            disposed=true;suspend();
            page?.removeEventListener?.('pagehide',suspend);
            page?.removeEventListener?.('pageshow',resume);
        }
        attach();
        page?.addEventListener?.('pagehide',suspend);
        page?.addEventListener?.('pageshow',resume);
        return Object.freeze({
            reveal:(node,options)=>play(node,{...options,phase:'enter'}),
            hide:(node,options)=>play(node,{...options,phase:'exit'}),
            cancel,phase:node=>active.get(node)?.phase,finishAll,dispose
        });
    }
    return {createMotion,EASING};
});
