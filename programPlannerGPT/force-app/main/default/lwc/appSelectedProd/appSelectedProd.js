import { LightningElement, api } from 'lwc';

import compactView from './compact.html';
import legacyView from './appSelectedProd.html';
export default class AppSelectedProd extends LightningElement {
    @api compact = false;
    render() { return this.compact ? compactView : legacyView; }

    @api
    selection;
    prodSelected = true;
    //haveProductsToShow = false;  
    
    // get selection(){
    //     return this.selectedProd;
    // }
    // set selection(value){
    //     this.selectedProd = value;
    //     console.log(this.selectedProd);
    //     this.processRecord();
    //     if(this.selectedProd.length>0){
    //         this.haveProductsToShow = true;
    //     }
         
    // } 
    // processRecord(){
    //     console.log('callBack '+ this.selectedProd);
        
    // }
//    renderedCallback(){
//     console.log(this.selection.length)
//     //    if(this.selection.length > 1){
//     //        this.prodSelected =true;
//     //    }else{
//     //        this.prodSelected = false; 
//     //    }
//    }
        removeProd(x){
            let xId = x.currentTarget.dataset.id || x.currentTarget.name; 
            this.dispatchEvent(new CustomEvent('update', {
                detail: xId
            })); 
            
        }
}