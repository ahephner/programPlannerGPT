import { LightningElement, api } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import compactView from './compact.html';
import legacyView from './dateModal.html';
export default class DateModal extends LightningElement {
    @api compact = false;
    render() { return this.compact ? compactView : legacyView; }

    get nativeAreaOptions() { return this.selOptions.map(option => ({ ...option, selected: option.value === this.areaId })); }
    handleNativeArea(event) { this.handleAreaChange({ detail: { value: event.target.value } }); }
    connectedCallback() { if (!this.areaId) this.areaId = this.selectedareaid || this.selOptions[0]?.value; }
    copyDate
    @api selectedareaid;
    selOptions = []
    aOptions; 
    areaId; 
    // connectedCallback(){
    //     this.setAreas();
    // }

    @api
    get areas(){
        return this.aOptions
    }
    set areas(value){
        this.aOptions = value;
        this.copyAreas(this.aOptions); 
    }
    copyAreas(data){
        this.selOptions = data.map(item=>({
            ...item,
            lable: item.label,
            value: item.value
        })).filter((x)=>x.label != 'All')

        this.areaId= this.selectedareaid; 
        
    }

    handleAreaChange(evt){
        this.areaId = evt.detail.value;;
    }
    handleDate(e){
        this.copyDate = e.target.value; 
    }
    
    closeModal(){
        this.dispatchEvent(new CustomEvent('close'));
    }
    submitDetails(){
        if(this.copyDate && this.areaId && this.areaId !== 'New'){
            let out = {date:this.copyDate, area: this.areaId}
            this.dispatchEvent(new CustomEvent('savedate',{
                detail: out 
            }))

        }else{
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Copy details required',
                    message: 'Choose a valid date and area before copying.',
                    variant: 'error'
                })
            )
        }

    }
}