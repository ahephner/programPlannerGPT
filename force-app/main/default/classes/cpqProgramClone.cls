public class cpqProgramClone {
    //to return new id and applications for later logic 
    public class returnWrapper{
        @AuraEnabled public string programId;
        @AuraEnabled public list<Application__c> backApps; 
    }
    
@AuraEnabled(cacheable=true)
    public static list<Program__c> isOwner(string recId){
        list<Program__c> accountOwner = [select Account__r.OwnerId, Account__c from program__c where id =: recId limit 1]; 
        return accountOwner; 
    }    
@AuraEnabled
    public static returnWrapper cpqProgramCloneStep1(string recId, boolean newAccount, string accountId){
        
        SavePoint sp = Database.setSavepoint();
         
        string err;
        string newProgramId; 
        List<Application__c> apps = new List<Application__c>();
        Program__c newPro;
        try{
           
            //get program
         Program__c oldPro = [select name, Account__c, year__c from Program__c where id = :recId]; 
			
            newPro = oldPro.clone(false); 
            newPro.Name += ' Cloned'; 
            if(newAccount==false){
                newPro.Account__c = accountId; 
            }
           insert newPro; 
            newProgramId = newPro.Id;
            
            if(newPro.id != null){
    			List<Area__c> areaCopy = new List<Area__c>();
     
                    for(Area__c a1 : [Select x.id, x.name, x.Area_Acres__c, x.Area_K_Total__c,x.Area_N_Total__c,  
                      x.Area_P_Total__c,x.Area_Sq_Feet__c,x.Date__c, x.Type__c, x.PrevID__c, Pref_U_of_M__c 
                      from area__c x where program__c = :recId]){ 
                        Area__c na = a1.clone(false);
                        na.Program__c  = newPro.id;
                        na.PrevID__c = a1.id; 
                        areaCopy.add(na);
                      }

    insert areaCopy; 
    date now = Date.today();
    for(area__c j: areaCopy){
        for(application__c ap : [select a.Id, a.Name, a.Area__c, a.repeat__c, a.Note__c , a.Clone__c, a.Type__c,
                                a.Date__c,  a.Weeks_Apart__c, a.Number_of_Apps__c, a.Prev_App_Id__c, Program_ID__c
                                 from Application__c a where a.area__c = :j.previd__c]){
                                    Application__c newApp = ap.clone(false);
                                    Date newDate = newApp.Date__c <= now ? newApp.Date__c.addDays(365) : newApp.Date__c; 
                                    newApp.Date__c = newDate; 
                                    newApp.area__c = j.Id;
                                    newApp.Prev_App_Id__c = ap.Id;
                                    newApp.Type__c = ap.Type__c; 
                                    newApp.Clone__c = True; 
                                    apps.add(newApp);
                                 }
    }
    insert apps; 

}
        }catch(exception e){
            Database.rollback(sp);
            err = string.valueOf(e); 
        }
        returnWrapper bw = new returnWrapper();
        bw.programId = newPro.Id;
        bw.backApps = apps; 
      
        return bw; 
    }

    


@AuraEnabled
public static String cloneProducts(String JSONSTRING) {

    String retMess = 'success';

    Map<String, String> appId = new Map<String, String>();
    List<App_Product__c> ListCloneProds = new List<App_Product__c>();

    try {
        JSONParser parser = JSON.createParser(JSONSTRING);

        while (parser.nextToken() != null) {
            if (parser.getCurrentToken() == JSONToken.START_ARRAY) {
                while (parser.nextToken() != null) {
                    if (parser.getCurrentToken() == JSONToken.START_OBJECT) {

                        Application__c temp =
                            (Application__c) parser.readValueAs(
                                Application__c.class
                            );

                        appId.put(temp.Prev_App_Id__c, temp.Id);
                        parser.skipChildren();
                    }
                }
            }
        }

        List<App_Product__c> prod = [
            SELECT Id,
                   Name,
                   Application__c,
                   Cost_per_Acre__c,
                   Cost_per_M__c,
                   K__c,
                   LBS_ACRE__c,
                   Margin__c,
                   N__c,
                   Note__c,
                   Note_Other__c,
                   OZ_M__c,
                   P__c,
                   Product__c,
                   Rate2__c,
                   Unit_Area__c,
                   Unit_Cost__c,
                   Unit_Price__c,
                   Units_Required__c,
                   Total_Price_LWC__c,
                   Apply_Percent__c, 
                   A_I_Chemical__c,A_I_Name__c,A_I_lbs_acre__c, Second_A_I_Chemical__c,
                   Second_A_I__c, Second_A_I_lbs_acre__c, Third_A_I_Chemical__c,
                   Third_A_I__c,Third_A_I_lbs_acre__c,Fourth_A_I_Chemical__c,
                   Fourth_A_I__c,Fourth_A_I_lbs_acre__c, A_E_lbs_acre__c, Measurement_Basis__c,
                   Second_A_E_lbs_acre__c, Second_Measurement_Basis__c, Third_A_E_lbs_acre__c, 
                   Third_Measurement_Basis__c, Fourth_A_E_lbs_acre__c, Fourth_Measurement_Basis__c
            FROM App_Product__c
            WHERE Application__c IN :appId.keySet()
        ];

        for (App_Product__c x : prod) {

            App_Product__c clonedProd = x.clone(false);

            clonedProd.Application__c =
                appId.get(x.Application__c);

            // Preserve Apply Percent or default to 100
            clonedProd.Apply_Percent__c =
                x.Apply_Percent__c != null
                    ? x.Apply_Percent__c
                    : 100;

            ListCloneProds.add(clonedProd);
        }

        if (!ListCloneProds.isEmpty()) {
            insert ListCloneProds;
        }

    } catch (Exception e) {
        retMess = String.valueOf(e);
    }

    return retMess;
}

@AuraEnabled
public static String cloneProductsWithPriceBooks(
    String JSONSTRING,
    List<String> priceBookIds
) {

    String retMess = 'success';

    Map<String, String> appId = new Map<String, String>();
    List<App_Product__c> ListCloneProds = new List<App_Product__c>();

    JSONParser parser = JSON.createParser(JSONSTRING);

    while (parser.nextToken() != null) {
        if (parser.getCurrentToken() == JSONToken.START_ARRAY) {
            while (parser.nextToken() != null) {
                if (parser.getCurrentToken() == JSONToken.START_OBJECT) {

                    Application__c temp =
                        (Application__c) parser.readValueAs(
                            Application__c.class
                        );

                    appId.put(temp.Prev_App_Id__c, temp.Id);
                    parser.skipChildren();
                }
            }
        }
    }

    try {

        List<App_Product__c> prod = [
            SELECT Name,
                   Application__c,
                   Cost_per_Acre__c,
                   Cost_per_M__c,
                   K__c,
                   LBS_ACRE__c,
                   Margin__c,
                   N__c,
                   Note__c,
                   Note_Other__c,
                   OZ_M__c,
                   P__c,
                   Product__c,
                   Rate2__c,
                   Unit_Area__c,
                   Unit_Cost__c,
                   Unit_Price__c,
                   Units_Required__c,
                   altPriceBookEntryId__c,
                   altPriceBookId__c,
                   altPriceBookName__c,
                   Product__r.Size__c,
                   Total_Price_LWC__c,
                   Apply_Percent__c, 
                   A_I_Chemical__c,A_I_Name__c,A_I_lbs_acre__c, Second_A_I_Chemical__c,
                   Second_A_I__c, Second_A_I_lbs_acre__c, Third_A_I_Chemical__c,
                   Third_A_I__c,Third_A_I_lbs_acre__c,Fourth_A_I_Chemical__c,
                   Fourth_A_I__c,Fourth_A_I_lbs_acre__c, A_E_lbs_acre__c, Measurement_Basis__c,
                   Second_A_E_lbs_acre__c, Second_Measurement_Basis__c, Third_A_E_lbs_acre__c, 
                   Third_Measurement_Basis__c, Fourth_A_E_lbs_acre__c, Fourth_Measurement_Basis__c
            FROM App_Product__c
            WHERE Application__c IN :appId.keySet()
        ];

        // Get unique product IDs to prevent excessive SOQL
        Set<String> uniqueProdIds = new Set<String>();

        for (App_Product__c x : prod) {
            uniqueProdIds.add(x.Product__c);
        }

        List<String> toList =
            new List<String>(uniqueProdIds);

        // Retrieve priority pricing for all products
        Map<String, Map<String, PricebookEntry>> priceList =
            getPriceBooks.mapPriorityBestPrice(
                priceBookIds,
                toList
            );

        for (App_Product__c x : prod) {

            App_Product__c clonedProd = x.clone(false);

            Map<String, PricebookEntry> singlePrice = priceList.get(x.Product__c);

            PricebookEntry pricing = singlePrice.get(x.Product__c);

            // Apply pricebook pricing
            clonedProd.altPriceBookEntryId__c = pricing.Id;

            clonedProd.altPriceBookId__c = pricing.Pricebook2Id;

            clonedProd.altPriceBookName__c = pricing.Pricebook2.Name;

            clonedProd.Unit_Price__c = pricing.UnitPrice;

            clonedProd.Margin__c = pricing.List_Margin_Calculated__c;

            clonedProd.Unit_Cost__c = pricing.Product_Cost__c;

            // Calculate cost per acre and per thousand
            costCals costs =
                cpqProgramClone.calcAcreCharge(
                    pricing.UnitPrice,
                    x.Product__r.Size__c,
                    x.Rate2__c,
                    x.Unit_Area__c
                );

            clonedProd.Cost_per_Acre__c = costs.costPerAcre;

            clonedProd.Cost_per_M__c = costs.costPerM;

            // Calculate total price
            clonedProd.Total_Price_LWC__c = pricing.UnitPrice * clonedProd.Units_Required__c;

            // Associate with new application
            clonedProd.Application__c = appId.get(x.Application__c);

            // Preserve Apply Percent or default to 100
            clonedProd.Apply_Percent__c =
                x.Apply_Percent__c != null
                    ? x.Apply_Percent__c
                    : 100;

            ListCloneProds.add(clonedProd);
        }

        // Insert cloned products
        if (!ListCloneProds.isEmpty()) {
            insert ListCloneProds;
        }

    } catch (Exception e) {
        retMess = String.valueOf(e);
    }

    return retMess;
}

    @AuraEnabled
    public static string cloneSingleApp(string appId, Date copyDate, string aId){
        string messBack; 
        try{
            Application__c newApp = new Application__c(); 
            List<App_Product__c> ListCloneProds = new List<App_Product__c>(); 
            Application__c ogApp = [SELECT Number_of_Apps__c, Name, Area__c, Child_Application__c, 
                                    Clone__c, Date__c, Application_K_Total__c, Month__c, Multi_Application__c, 
                                    Application_N_Total__c, Note__c, Application_P_Total__c, Parent_Application__c, Prev_App_Id__c, 
                                    Product_List__c, Repeat__c, Converted__c,
                                    Total_Units__c, Week__c, Weeks_Apart__c FROM Application__c WHERE Id =: appId limit 1];
            
            newApp = ogApp.clone(false, false, false, false); 
            newApp.Name = newApp.Name + ' c';
            newApp.Date__c = copyDate; 
            newApp.Area__c = aId; 
            newApp.Converted__c = false; 
            insert newApp; 
            id idForAppProduct = newApp.Id; 
            
            //get products
             List<App_Product__c> prod = new List<App_Product__c>([SELECT Name, Application__c, Cost_per_Acre__c, Cost_per_M__c, 
                                 							       K__c, LBS_ACRE__c, Margin__c, N__c, Note__c, Note_Other__c, 
                                 							       OZ_M__c, P__c, Product__c, Rate2__c, Unit_Area__c, Unit_Cost__c, 
                                           					       Unit_Price__c, Units_Required__c, Apply_Percent__c, 
                                                                   A_I_Chemical__c,A_I_Name__c,A_I_lbs_acre__c, Second_A_I_Chemical__c,
                                                                   Second_A_I__c, Second_A_I_lbs_acre__c, Third_A_I_Chemical__c,
                                                                   Third_A_I__c,Third_A_I_lbs_acre__c,Fourth_A_I_Chemical__c,
                                                                   Fourth_A_I__c,Fourth_A_I_lbs_acre__c, A_E_lbs_acre__c, Measurement_Basis__c,
                                                                   Second_A_E_lbs_acre__c, Second_Measurement_Basis__c, Third_A_E_lbs_acre__c, 
                                                                   Third_Measurement_Basis__c, Fourth_A_E_lbs_acre__c, Fourth_Measurement_Basis__c
                                                                   FROM App_Product__c 
                                                                   where Application__c =: appId]);
            system.debug('new id '+ idForAppProduct); 
         for(App_Product__c x: prod){
             	system.debug('for app '+x);
                App_Product__c clonedProd = x.clone(false);	
             	clonedProd.Application__c = idForAppProduct; 
                clonedProd.Apply_Percent__c = x.Apply_Percent__c != null ? x.Apply_Percent__c : 100;
             	ListCloneProds.add(clonedProd); 
         }
         
         if(ListCloneProds.size()>= 1){
             insert ListCloneProds;
             messBack = 'success'; 
         }
        }catch(exception e){
            messBack = string.valueof(e); 
        }
        
        //string messBack = 'appId '+appId + ' Date: '+copyDate; 
        //string messBack = 'hello from apex'; 
        return messBack;
    }
    
    public class costCals{
        public Decimal costPerAcre {get;set;}
        public Decimal costPerM {get;set;}
    }
    public static costCals calcAcreCharge(Decimal productPrice, 
                                   Decimal unitSize, 
                                   Decimal prodRate, 
                                   string unitOfMeasure){
        costCals costs = new costCals();
        Decimal acreCharge; 
        Decimal mCharge;                                
        Decimal priceOfUnit = productPrice/unitSize;
                                      // system.debug('UnitSize '+unitSize + ' rate '+prodRate); 
                                       //system.debug('priceOfUnit '+priceOfUnit + ' math '+priceOfUnit *prodRate);
                                       if(unitofMeasure.contains('Acre')){
                                           	   acreCharge = priceOfUnit *prodRate;
                                           	   mCharge = (prodRate/43.56)*priceOfUnit; 
                                       	//system.debug('per acre '+acreCharge);
                                       }else{
                                           //system.debug('per thousand');
                                           	   acreCharge = priceOfUnit * (prodRate *43.56);
                                           	   mCharge = priceOfUnit * prodRate;
                                       }
        costs.costPerAcre = acreCharge.setScale(2);
        costs.costPerM = mCharge.setScale(2);                                
        return costs; 
    }
}