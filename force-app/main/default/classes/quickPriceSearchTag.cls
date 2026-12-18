public class quickPriceSearchTag {

    public with sharing class searchQuickWrapper {

        @AuraEnabled
        public List<Tag__c> tags { get; set; }

        @AuraEnabled
        public Boolean backUpSearchUsed { get; set; }

        @AuraEnabled
        public List<PricebookEntry> pricing { get; set; }
    }

    @AuraEnabled(cacheable = true)
    public static searchQuickWrapper cpqSearchTag(String searchKey, Boolean searchWareHouse, String backUpSearch,String warehouseKey) {

        searchQuickWrapper sw = new searchQuickWrapper();

        sw.tags = new List<Tag__c>();
        sw.pricing = new List<PricebookEntry>();
        sw.backUpSearchUsed = false;

        if (String.isBlank(searchKey)) {
            return sw;
        }

        String whKey = '%' + warehouseKey + '%';

        List<List<SObject>> searchList = Search.query(searchKey);

        Set<Id> product2Id = new Set<Id>();

        // Collect product IDs from the primary search
        for (SObject x : searchList[0]) {

            Id productId = (Id)x.get('Product__c');

            if (productId != null) {
                product2Id.add(productId);
            }
        }

        // Primary warehouse search returned no results
        if (
            searchWareHouse == true &&
            searchList[0].isEmpty() &&
            String.isNotBlank(backUpSearch)
        ) {

            searchList = Search.query(backUpSearch);

            // Rebuild product IDs using backup search results
            product2Id.clear();

            for (SObject x : searchList[0]) {

                Id productId = (Id)x.get('Product__c');

                if (productId != null) {
                    product2Id.add(productId);
                }
            }

            if (!searchList[0].isEmpty()) {

                List<Tag__c> whInventory = new List<Tag__c>();

                if (
                    !product2Id.isEmpty() &&
                    String.isNotBlank(warehouseKey)
                ) {

                    whInventory = [
                        SELECT
                            Id,
                            Tag_Description__c,
                            Search_Slug_2__c,
                            Product__c,
                            Product_Name__c,
                            Product__r.Temp_Unavailable__c,
                            Product__r.Temp_Mess__c,
                            ATS_Score__c,
                            Stock_Status__c,
                            W_Focus_Product__c,
                            W_Product_Profitability__c,
                            W_Program_Score__c,
                            W_Inventory_Score__c,
                            Floor_Price__c,
                            Product__r.Total_Product_Items__c,
                            Product__r.Floor_Type__c,
                            Product__r.Agency_Pricing__c,
                            Product__r.Product_Status__c,
                            Product_Code__c,

                            // Program Builder fields
                            Product__r.Size__c,
                            Product__r.Product_Type__c,
                            Product__r.N__c,
                            Product__r.P__c,
                            Product__r.K__c,
                            Product__r.hasFertilizer__c,
                            Product__r.X1_Gallon_Weight__c,
                            Product__r.ERP_Name__c,
                            Product__r.Website_Label__c,
                            
                            // First active ingredient
                            Product__r.Chem_Load__r.Id,
                            Product__r.Chem_Load__r.Chemical_Name__c,
                            Product__r.Chem_Load__r.Chemical__c,
                            Product__r.Chem_Load__r.Load__c,
                            Product__r.Chem_Load__r.AI_Per_LB__c,
                            Product__r.Chem_Load__r.Measurement_Basis__c,
                            Product__r.Chem_Load__r.Acid_Equivalent__c,
                            Product__r.Chem_Load__r.AE_Per_LB__c,
                            Product__r.Chem_Load__r.AE_Per_Gallon__c,
                            
                            // Second active ingredient
                            Product__r.Chem_Load_2__r.Id,
                            Product__r.Chem_Load_2__r.Chemical_Name__c,
                            Product__r.Chem_Load_2__r.Chemical__c,
                            Product__r.Chem_Load_2__r.Load__c,
                            Product__r.Chem_Load_2__r.AI_Per_LB__c,
                            Product__r.Chem_Load_2__r.Measurement_Basis__c,
                            Product__r.Chem_Load_2__r.Acid_Equivalent__c,
                            Product__r.Chem_Load_2__r.AE_Per_LB__c,
                            Product__r.Chem_Load_2__r.AE_Per_Gallon__c,
                            
                            // Third active ingredient
                            Product__r.Chem_Load_3__r.Id,
                            Product__r.Chem_Load_3__r.Chemical_Name__c,
                            Product__r.Chem_Load_3__r.Chemical__c,
                            Product__r.Chem_Load_3__r.Load__c,
                            Product__r.Chem_Load_3__r.AI_Per_LB__c,
                            Product__r.Chem_Load_3__r.Measurement_Basis__c,
                            Product__r.Chem_Load_3__r.Acid_Equivalent__c,
                            Product__r.Chem_Load_3__r.AE_Per_LB__c,
                            Product__r.Chem_Load_3__r.AE_Per_Gallon__c,
                            
                            // Fourth active ingredient
                            Product__r.Chem_Load_4__r.Id,
                            Product__r.Chem_Load_4__r.Chemical_Name__c,
                            Product__r.Chem_Load_4__r.Chemical__c,
                            Product__r.Chem_Load_4__r.Load__c,
                            Product__r.Chem_Load_4__r.AI_Per_LB__c,
                            Product__r.Chem_Load_4__r.Measurement_Basis__c,
                            Product__r.Chem_Load_4__r.Acid_Equivalent__c,
                            Product__r.Chem_Load_4__r.AE_Per_LB__c,
                            Product__r.Chem_Load_4__r.AE_Per_Gallon__c


                        FROM Tag__c

                        WHERE Product__r.IsActive = true
                        AND Stock_Status__c != null
                        AND Stock_Status__c != 'Non-Stock'
                        AND Search_Slug_2__c LIKE :whKey
                        AND Product__c IN :product2Id
                    ];
                }

                if (!whInventory.isEmpty()) {

                    sw.tags = whInventory;
                    sw.backUpSearchUsed = false;

                } else {

                    sw.tags = (List<Tag__c>)searchList[0];
                    sw.backUpSearchUsed = true;
                }
            }

        } else if (!searchList[0].isEmpty()) {

            sw.tags = (List<Tag__c>)searchList[0];
            sw.backUpSearchUsed = false;
        }

        // Collect IDs from the final returned tags.
        // Only retrieve pricing for products being returned.
        product2Id.clear();

        for (Tag__c tag : sw.tags) {

            if (tag.Product__c != null) {
                product2Id.add(tag.Product__c);
            }
        }

        if (!product2Id.isEmpty()) {

            sw.pricing = [
                SELECT
                    Id,
                    Product2Id,
                    Floor_Price__c,
                    Floor_Margin__c,
                    Level_1_UserView__c,
                    Level_One_Margin__c,
                    Level_2_UserView__c,
                    Level_2_Margin__c,
                    Product_Cost__c

                FROM PricebookEntry

                WHERE Product2Id IN :product2Id
                AND Pricebook2Id = '01s410000077vSKAAY'
                AND Product2.IsActive = true
            ];
        }

        return sw;
    }
}