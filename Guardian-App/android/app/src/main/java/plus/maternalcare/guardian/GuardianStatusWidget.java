package plus.maternalcare.guardian;
public class GuardianStatusWidget extends GuardianWidget {
    @Override int layout() { return R.layout.widget_guardian_status; }
    @Override boolean emergency() { return false; }
}
