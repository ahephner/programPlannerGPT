public class appProduct {
    //get areas that are already defined; 
 @AuraEnabled(Cacheable=true)
   public static list<areaWrapper> getAreas(ID recordId){
       list<areaWrapper> aw = new list<areaWrapper>();
       for(area__c x:[select id, name, Pref_U_of_M__c from area__c where program__c = :recordId]){
           aw.add(new areaWrapper(x.name, x.id, x.Pref_U_of_M__c));
       }
      aw.add(new areaWrapper('New', 'New', 'New'));
       system.debug(aw); 
       return aw; 
   }
    //get areas for quick edit
    @AuraEnabled
    public static list<Area__c> areaModel(string recordId){
        try {
             
            list<Area__c> areas = [select Id, Name, Area_Acres__c , Area_Sq_Feet__c, Pref_U_of_M__c from Area__c where Program__c = :recordId];
            return areas; 
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }
    //this is for the pdf wizard to grab the current applications to allow user to select
    //don't mind areaWrapper name I should have named that class something more generic. areaWrapper will support anything that requires a label value return pair 
 //    @AuraEnabled(Cacheable=true)
   //public static list<areaWrapper> getAppPDF(ID recordId){
     //  list<areaWrapper> appPDf = new list<areaWrapper>();
       //for(application__c x:[select id, name from application__c where Program_ID__c = :recordId]){
         //  appPDF.add(new areaWrapper(x.name, x.id));
      // }
       //system.debug(appPDF);
       //return appPDF; 
   //}
	@AuraEnabled
    public static list<Application__c> getAppForCalendar(id recId){
                list<application__c> apps = [Select Name, Id, Date__c, Area_Name__c, Total_Price_ap__c, Customer_Name__c, Program_Name__c, Area__c,
                                     Converted__c, area__r.program__r.account__c, Type__c,
                                     area__r.program__r.account__r.BillingLatitude,area__r.program__r.account__r.BillingLongitude from Application__c where Program_ID__c =: recId order by date__c asc];
        //system.debug(apps);
        return apps;
    }
    
    public class ApplicationWrapper {
    	@AuraEnabled public Application__c app;
    	@AuraEnabled public Boolean hasFloorViolation;
	}	
    @AuraEnabled(Cacheable=true)
	public static List<ApplicationWrapper> getAppsWViolations(Id recordId) {
    	List<ApplicationWrapper> results = new List<ApplicationWrapper>();

    	List<Application__c> apps = [
        	SELECT Name, Id, Date__c, Area_Name__c, Total_Price_ap__c, Customer_Name__c,
               	Program_Name__c, Area__c, Converted__c, Type__c,
               	Area__r.Program__r.Account__r.BillingLatitude,
               	Area__r.Program__r.Account__r.BillingLongitude,
               (
                   SELECT Id, Floor_Violation__c
                   FROM App_Products__r
                   WHERE Floor_Violation__c = true
                   LIMIT 1
               )
        	FROM Application__c
        	WHERE Program_ID__c = :recordId
        	ORDER BY Date__c ASC
    ];

    for (Application__c app : apps) {
        ApplicationWrapper wrap = new ApplicationWrapper();
        wrap.app = app;
        wrap.hasFloorViolation = app.App_Products__r != null && !app.App_Products__r.isEmpty();
        results.add(wrap);
    }

    return results;
}


    @AuraEnabled(Cacheable=true)
    public static list<Application__c> getApps(ID recordId){
      
        list<application__c> apps = [Select Name, Id, Date__c, Area_Name__c, Total_Price_ap__c, Customer_Name__c, Program_Name__c, Area__c,
                                     Converted__c,Type__c,
                                     area__r.program__r.account__r.BillingLatitude,area__r.program__r.account__r.BillingLongitude from Application__c where Program_ID__c =: recordId order by date__c asc];
        //system.debug(apps);
        return apps;
            
    }
    //get area details when adding to the program 
    @AuraEnabled
    public static list<Area__c> areaInfo(string ai){
        list<area__c> a = [select Area_Sq_Feet__c, name, Pref_U_of_M__c, Required_Gallons__c from area__c where id =:ai limit 1 ];
        //system.debug(a);
        return a; 
    }
    //update application can't use cacheable or cant edita
    @AuraEnabled
    public static List<App_Product__c> appProducts(string app){
        List<App_Product__c> prods = [Select id, Product__c, Product_Name__c,Application__c,Application__r.Name, Application__r.Area__r.Pref_U_of_M__c, 
                                      Application__r.Date__c,Application__r.Note__c, Unit_Area__c, Rate2__c, Area__c, Note__c,Unit_Price__c,Product__r.Agency_Pricing__c,
                                      Total_Price__c, Units_Required__c, Total_Used_f__c,Product_Size__c, Application__r.Area__c,Application__r.Total_Price__c,
                                      Application__r.Area__r.Area_Sq_Feet__c,Application__r.Area__r.Area_Acres__c,Margin__c,Product_Cost__c, Product_SDS_Label__c,
                                      Product_Code__c, Product__r.Product_Type__c,Product__r.N__c, Product__r.K__c, Product__r.P__c,Note_Other__c,
                                      Product__r.hasFertilizer__c, product__r.X1_Gallon_Weight__c, Product__r.Floor_Price__c,Manual_Charge_Size__c,
                                      N__c, P__c, K__c, Application__r.Multi_Application__c, Application__r.prev_app_id__c, Application__r.Parent_Application__c,
                                      Cost_per_M__c, Cost_per_Acre__c,Application__r.Area__r.Program__r.Account__c,Product__r.Website_Label__c,
                                      Application__r.Program_ID__c, Application__r.Area__r.Required_Gallons__c,altPriceBookName__c, isLowVol__c, Spray_Vol_M__c,
                                      Application__r.Direct_Ship__c,Cost_per_100__c,Cost_per_Gallon__c, Application__r.Tank_Size__c, Application__r.Spray_Vol__c,
                                      Application__r.Spray_Vol_Meas__c, Apply_Percent__c,A_I_lbs_acre__c,
                                        A_I_Chemical__c,A_I_Name__c,Second_A_I_Chemical__c,Second_A_I__c,Second_A_I_lbs_acre__c,
                                        Third_A_I_Chemical__c,Third_A_I__c,Third_A_I_lbs_acre__c,Fourth_A_I_Chemical__c,Fourth_A_I__c,Fourth_A_I_lbs_acre__c,
                                        Product__r.Chem_Load__r.Id,Product__r.Chem_Load__r.Chemical_Name__c,Product__r.Chem_Load__r.Load__c,
                                        Product__r.Chem_Load__r.Chemical__c,Product__r.Chem_Load__r.AI_Per_LB__c,Product__r.Chem_Load_2__r.Id,Product__r.Chem_Load_2__r.Chemical_Name__c,
                                        Product__r.Chem_Load_2__r.Load__c,Product__r.Chem_Load_2__r.Chemical__c,Product__r.Chem_Load_2__r.AI_Per_LB__c,Product__r.Chem_Load_3__r.Id,
                                        Product__r.Chem_Load_3__r.Chemical_Name__c,Product__r.Chem_Load_3__r.Load__c,Product__r.Chem_Load_3__r.Chemical__c,Product__r.Chem_Load_3__r.AI_Per_LB__c,
                                        Product__r.Chem_Load_4__r.Id,Product__r.Chem_Load_4__r.Chemical_Name__c,Product__r.Chem_Load_4__r.Load__c,Product__r.Chem_Load_4__r.Chemical__c,
                                        Product__r.Chem_Load_4__r.AI_Per_LB__c,
                                        
                                        Product__r.Chem_Load__r.Measurement_Basis__c,Product__r.Chem_Load__r.Acid_Equivalent__c,Product__r.Chem_Load__r.AE_Per_LB__c,Product__r.Chem_Load__r.AE_Per_Gallon__c,
                                        Product__r.Chem_Load_2__r.Measurement_Basis__c, Product__r.Chem_Load_2__r.Acid_Equivalent__c,Product__r.Chem_Load_2__r.AE_Per_LB__c,Product__r.Chem_Load_2__r.AE_Per_Gallon__c,
                                        Product__r.Chem_Load_3__r.Measurement_Basis__c,Product__r.Chem_Load_3__r.Acid_Equivalent__c,Product__r.Chem_Load_3__r.AE_Per_LB__c,Product__r.Chem_Load_3__r.AE_Per_Gallon__c,
                                        Product__r.Chem_Load_4__r.Measurement_Basis__c,Product__r.Chem_Load_4__r.Acid_Equivalent__c,Product__r.Chem_Load_4__r.AE_Per_LB__c,Product__r.Chem_Load_4__r.AE_Per_Gallon__c,
                                        A_E_lbs_acre__c,Second_A_E_lbs_acre__c,Third_A_E_lbs_acre__c,Fourth_A_E_lbs_acre__c,
                                        Measurement_Basis__c,Second_Measurement_Basis__c,Third_Measurement_Basis__c, Fourth_Measurement_Basis__c
                                        
                                        from App_Product__c where Application__c =: app];
        
        return prods; 
    }
    
    //needs reworked to non (Cacheable=true) because reps will be adding new products and expecting them to return in filter
        @AuraEnabled(cacheable=true)
    public static List<App_Product__c> dataTableBuildFilter(string program){
        List<App_Product__c> prods = [Select id,Product_Name__c,Application__r.Area__c
                                      from App_Product__c where Application__r.Area__r.Program__c =: program];
        
        return prods; 
    }
    
   //Get pricing for update
   @AuraEnabled
    public static List<PricebookEntry> pricing(list<string> ids){
        
        List<PricebookEntry> prods = [select Product2Id, Product_Cost__c, Level_1_UserView__c,Level_2_UserView__c, 
                                     Floor_Price__c from pricebookentry where Product2Id IN :ids and PriceBook2Id = '01s410000077vSKAAY'];
        system.debug(prods);
        return prods; 
    }
    //Product Search
    @AuraEnabled(cacheable = true) 
    public static PricebookEntry[] searchProduct2(string searchKey, string cat, string family){
      string searchterm = '%' + searchKey + '%'; 
      string category = cat; 
      string pf = family; 
      string pbId = '01s410000077vSKAAY';  
      //will need for full
      //string pClass = 'Simple';
            String query = 'Select Id, Product2Id,'
                + '  Product2.ProductCode, Product2.Name, Product2.Product_Status__c, Product2.Product_Family__c, Product2.Subcategory__c, Product2.Ship_Weight__c, Product2.Pallet_Qty__c,'
                + '  Product2.Floor_Type__c, Product2.Floor_Price__c, Product2.Last_Purchase_Price__c, Agency_Product__c, product2.Total_Product_Items__c, Product2.Temp_Unavailable__c,'
                + ' Floor_Price__c, Level_1_UserView__c, Level_One_Margin__c, Level_2_UserView__c, Level_2_Margin__c, Product_Cost__c, Product2.Temp_Mess__c, '
                + ' Product2.N__c, Product2.K__c, Product2.P__c, Product2.hasFertilizer__c, product2.X1_Gallon_Weight__c'
                + ' From PricebookEntry Where IsActive = True AND Product2.Include_in_Programs__c = True AND Pricebook2Id =: pbId  AND' ; 
     //AND Product2.ProductClass =:pClass
      if(!searchterm.contains('null') && category == 'All' && pf == 'All'){
          //system.debug('1');
          query += ' (Product2.ProductCode like :searchTerm or Product2.Name like :searchTerm)';
         /// system.debug('2');
      }else if (!searchterm.contains('null') && category != 'All' && pf == 'All'){
          //system.debug('3');
          query += ' (Product2.ProductCode like :searchTerm or Product2.Name like :searchTerm) and Product2.subcategory__c =:category';
      }else if(!searchterm.contains('null') && category == 'All' && pf != 'All'){
          //system.debug('4');
          query += ' (Product2.ProductCode like :searchTerm or Product2.Name like :searchTerm) and Product2.Product_Family__c =:pf';
      }else if(!searchterm.contains('null') && category != 'All' && pf != 'All'){
          //system.debug('5');
          query += ' (Product2.ProductCode like :searchTerm or Product2.Name like :searchTerm) and Product2.Product_Family__c =:pf and Product2.subcategory__c =:category';
      }else if (searchterm.contains('null') && category != 'All' && pf == 'All'){
          //system.debug('6');
          query += ' Product2.subcategory__c =:category';
      }else if(searchterm.contains('null')  && category == 'All' && pf != 'All'){
          //system.debug('7');
          query += ' Product2.Product_Family__c =:pf';
      }else if(searchterm.contains('null') && category != 'All' && pf != 'All'){
          //system.debug('8');
          query += ' Product2.Product_Family__c =:pf and Product2.subcategory__c =:category'; 
      }else{
 
      } 
        query += ' order by Product_Status__c  desc nulls last';         
       
       list<PricebookEntry> results = Database.query(query);
            
      return results;
    }
   //Historic products
   @AuraEnabled(cacheable = true)
    public static List<OpportunityLineItem> history(string appdate, string custId){
        date ogDate = Date.valueOf(appDate);
        date backDate = ogDate.addMonths(-13);
        date frontDate = ogDate.addMonths(-11);
        //system.debug('from '+backDate+' to '+frontDate + ' acc id '+ custId);
        list<OpportunityLineItem> opLines = [select id, product2.name,product2.Product_Status__c,CPQ_Unit_Price__c, ProductCode,product2.Floor_Price__c,product2.Product_Type__c,
                                             Product2.Agency_Pricing__c,Product2.Product_Cost__c,Product2.Size__c, Product2.N__C, Product2.P__c, Product2.K__c,
                                             Product2.hasFertilizer__c, Product2.X1_Gallon_Weight__c,Product2.Website_Label__c,Product2.Subcategory__c,
                                             Product2.Chem_Load__r.Chemical_Name__c, Product2.Chem_Load__r.Load__c, Product2.Chem_Load__r.Chemical__c,Product2.Chem_Load__r.AI_Per_LB__c,
                                             Product2.Chem_Load_2__r.Chemical_Name__c, Product2.Chem_Load_2__r.Load__c, Product2.Chem_Load_2__r.Chemical__c, Product2.Chem_Load_2__r.AI_Per_LB__c,
                                             Product2.Chem_Load_3__r.Chemical_Name__c, Product2.Chem_Load_3__r.Load__c, Product2.Chem_Load_3__r.Chemical__c, Product2.Chem_Load_3__r.AI_Per_LB__c,
                                             Product2.Chem_Load_4__r.Chemical_Name__c, Product2.Chem_Load_4__r.Load__c, Product2.Chem_Load_4__r.Chemical__c, Product2.Chem_Load_4__r.AI_Per_LB__c,
                                             opportunity.closeDate, opportunity.StageName, opportunity.Name from opportunitylineitem 
                                             where Account__c=:custId and Opportunity.CloseDate >=: backDate AND Opportunity.CloseDate <=: frontDate];
        system.debug(opLines);
        if(opLines.size()>0){
            return opLines;
        }else{
           return null; 
        }
         
    }  
    
    @AuraEnabled
    public static List<App_Product__c> allAppProducts(string rec){
        
        List<App_Product__c> prods = [Select id, Product__c, Product_Name__c,Application__c,Application__r.Name, Application__r.Area__r.Pref_U_of_M__c, 
                                      Application__r.Date__c,Application__r.Note__c, Unit_Area__c, Rate2__c, Area__c, Note__c,Unit_Price__c,Product__r.Agency_Pricing__c,
                                      Total_Price__c, Units_Required__c, Total_Used_f__c,Product_Size__c, Application__r.Area__c,Application__r.Total_Price__c,
                                      Application__r.Area__r.Area_Sq_Feet__c,Application__r.Area__r.Area_Acres__c,Margin__c,Product_Cost__c, Product_SDS_Label__c,
                                      Product_Code__c, Product__r.Product_Type__c,Product__r.N__c, Product__r.K__c, Product__r.P__c,Note_Other__c,Apply_Percent__c,
                                      Product__r.hasFertilizer__c, product__r.X1_Gallon_Weight__c, Product__r.Floor_Price__c,Manual_Charge_Size__c,
                                      N__c, P__c, K__c, Application__r.Multi_Application__c, Application__r.prev_app_id__c, Application__r.Parent_Application__c,
                                      Cost_per_M__c, Cost_per_Acre__c,Application__r.Area__r.Program__r.Account__c,Product__r.Website_Label__c,
                                      Application__r.Program_ID__c, Application__r.Area__r.Required_Gallons__c,altPriceBookName__c, isLowVol__c, Spray_Vol_M__c,
                                      Application__r.Direct_Ship__c,Cost_per_100__c,Cost_per_Gallon__c, Application__r.Tank_Size__c, Application__r.Spray_Vol__c,
                                      Application__r.Spray_Vol_Meas__c,
                                      A_I_Chemical__c, A_I_Name__c, A_I_lbs_acre__c,Second_A_I_Chemical__c,Second_A_I__c,Second_A_I_lbs_acre__c,
                                      Third_A_I_Chemical__c,Third_A_I__c,Third_A_I_lbs_acre__c,Fourth_A_I_Chemical__c,Fourth_A_I__c,Fourth_A_I_lbs_acre__c,
                                      Product__r.Chem_Load__c, Product__r.Chem_Load_2__c, Product__r.Chem_Load_3__c, Product__r.Chem_Load_4__c,
                                      Product__r.Chem_Load__r.Id,
                                        Product__r.Chem_Load__r.Chemical__c,
                                        Product__r.Chem_Load__r.Chemical_Name__c,
                                        Product__r.Chem_Load__r.Load__c,
                                        Product__r.Chem_Load__r.AI_Per_LB__c,

                                        Product__r.Chem_Load_2__r.Id,
                                        Product__r.Chem_Load_2__r.Chemical__c,
                                        Product__r.Chem_Load_2__r.Chemical_Name__c,
                                        Product__r.Chem_Load_2__r.Load__c,
                                        Product__r.Chem_Load_2__r.AI_Per_LB__c,

                                        Product__r.Chem_Load_3__r.Id,
                                        Product__r.Chem_Load_3__r.Chemical__c,
                                        Product__r.Chem_Load_3__r.Chemical_Name__c,
                                        Product__r.Chem_Load_3__r.Load__c,
                                        Product__r.Chem_Load_3__r.AI_Per_LB__c,
                                        
                                        Product__r.Chem_Load_4__r.Id,
                                        Product__r.Chem_Load_4__r.Chemical__c,
                                        Product__r.Chem_Load_4__r.Chemical_Name__c,
                                        Product__r.Chem_Load_4__r.Load__c,
                                        Product__r.Chem_Load_4__r.AI_Per_LB__c
                                      
                                      from App_Product__c where Application__r.Area__r.Program__c =: rec];
        
        return prods; 
    }
    @AuraEnabled
    public static Map<String, Object> getAddressInfo(string streetAddress){
        system.debug(streetAddress); 
        Map<string,object> options = new Map<String,Object> {
            'version' => '1', // Required. Version of the API endpoint. Must be '1'.
            'address' => streetAddress
        };
            
		Map<String, Object> response = maps.API.Geocode(options);
        
        return response; 
    }
}