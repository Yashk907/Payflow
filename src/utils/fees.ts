

export const calculateAmount = (
  amount : number,
  feesBps : number = 200,
  fixedFee : number = 0
 ) : {
  fees : number,
  merchantAmount : number
 }=>{
 const fees = Math.round((amount * feesBps) / 10000) + fixedFee;
  const merchantAmount = amount - fees;
  return {fees,merchantAmount}
}